import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import type { OcrStatus } from '@viraldocs/shared';

// Bind pdfjs worker in-process so serverless bundlers do not rely on dynamic worker file lookup.
const globalScope = globalThis as unknown as { pdfjsWorker?: unknown };
if (!globalScope.pdfjsWorker) {
  globalScope.pdfjsWorker = pdfjsWorker;
}
import { env } from '../../config/env.js';
import {
  PermanentExtractionError,
  type DocumentExtractionResult,
  type ExtractedBlock,
  type ExtractedPage,
} from './extraction.types.js';

interface TextCell {
  text: string;
  x: number;
  y: number;
  width: number;
}

interface TextLine {
  y: number;
  cells: TextCell[];
  joinedText: string;
}

function normalizeHeaderFooterLine(line: string): string {
  return line
    .trim()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function groupItemsIntoLines(items: unknown[]): TextLine[] {
  const cells: TextCell[] = [];

  for (const raw of items) {
    if (
      typeof raw !== 'object' ||
      raw === null ||
      !('str' in raw) ||
      !('transform' in raw)
    ) {
      continue;
    }
    const item = raw as { str: string; transform: number[]; width?: number };
    const text = item.str.replace(/\s+/g, ' ').trim();
    if (!text) continue;

    const x = Number(item.transform[4] ?? 0);
    const y = Number(item.transform[5] ?? 0);
    const width = Number(item.width ?? text.length * 4);
    cells.push({ text, x, y, width });
  }

  if (cells.length === 0) return [];

  // Sort top-to-bottom (descending PDF Y), then left-to-right (ascending X)
  cells.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 2.8) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: TextLine[] = [];
  for (const cell of cells) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine.y - cell.y) <= 2.8) {
      lastLine.cells.push(cell);
    } else {
      lines.push({ y: cell.y, cells: [cell], joinedText: '' });
    }
  }

  for (const line of lines) {
    line.cells.sort((a, b) => a.x - b.x);
    // Merge adjacent cells within the same column into single visual cell groups
    const merged: TextCell[] = [];
    for (const c of line.cells) {
      const prev = merged[merged.length - 1];
      if (prev && c.x - (prev.x + prev.width) < 12) {
        prev.text = `${prev.text} ${c.text}`.trim();
        prev.width = Math.max(prev.width, c.x + c.width - prev.x);
      } else {
        merged.push({ ...c });
      }
    }
    line.cells = merged;
    line.joinedText = merged.map((c) => c.text).join(' ').trim();
  }

  return lines.filter((l) => l.joinedText.length > 0);
}

function isTableCandidateRow(line: TextLine): boolean {
  return line.cells.length >= 2;
}

function formatMarkdownTable(rows: TextLine[]): string {
  const maxCols = Math.max(...rows.map((r) => r.cells.length));
  if (maxCols < 2) {
    return rows.map((r) => r.joinedText).join('\n');
  }

  // Cluster column anchor X-positions from header/all rows
  const allXs = rows
    .flatMap((r) => r.cells.map((c) => c.x))
    .sort((a, b) => a - b);
  const anchors: number[] = [];
  for (const x of allXs) {
    if (anchors.length === 0 || x - anchors[anchors.length - 1] > 28) {
      anchors.push(x);
    }
  }

  const colCount = Math.min(Math.max(anchors.length, maxCols), 12);
  const grid = rows.map((row) => {
    const out = Array<string>(colCount).fill('');
    for (let i = 0; i < row.cells.length; i++) {
      const cell = row.cells[i];
      let bestIdx = Math.min(i, colCount - 1);
      if (anchors.length >= 2 && anchors.length === colCount) {
        let bestDist = Infinity;
        for (let a = 0; a < anchors.length; a++) {
          const dist = Math.abs(cell.x - anchors[a]);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = a;
          }
        }
      }
      out[bestIdx] = out[bestIdx]
        ? `${out[bestIdx]} ${cell.text}`.replace(/\|/g, '\\|').trim()
        : cell.text.replace(/\|/g, '\\|').trim();
    }
    return out;
  });

  const header = `| ${grid[0].join(' | ')} |`;
  const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = grid.slice(1).map((r) => `| ${r.join(' | ')} |`);
  return [header, sep, ...body].join('\n');
}

function buildBlocksFromLines(lines: TextLine[]): ExtractedBlock[] {
  if (lines.length === 0) return [];

  const blocks: ExtractedBlock[] = [];
  let textRun: string[] = [];
  let i = 0;

  const flushText = () => {
    const joined = textRun.join('\n').trim();
    if (joined) {
      blocks.push({ text: joined, isTable: false });
    }
    textRun = [];
  };

  while (i < lines.length) {
    if (isTableCandidateRow(lines[i])) {
      let j = i;
      while (j < lines.length && isTableCandidateRow(lines[j])) {
        j++;
      }
      const runLength = j - i;
      if (runLength >= 3) {
        flushText();
        const tableRows = lines.slice(i, j);
        blocks.push({
          text: formatMarkdownTable(tableRows),
          isTable: true,
        });
        i = j;
        continue;
      }
    }
    textRun.push(lines[i].joinedText);
    i++;
  }

  flushText();
  return blocks;
}

export async function extractPdfDocument(
  buffer: Buffer
): Promise<DocumentExtractionResult> {
  if (buffer.length === 0) {
    throw new PermanentExtractionError('PDF file is empty.');
  }

  let pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']> | null =
    null;

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdf = await loadingTask.promise;
  } catch (err) {
    throw new PermanentExtractionError(
      `Unable to parse PDF file (corrupted or unsupported format): ${
        err instanceof Error ? err.message : 'Parse error'
      }`
    );
  }

  try {
    const pageCount = pdf.numPages;
    if (pageCount <= 0) {
      throw new PermanentExtractionError('PDF contains zero pages.');
    }

    const rawPageLines: TextLine[][] = [];
    const unsupportedPages: number[] = [];

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        const lines = groupItemsIntoLines(textContent.items);
        rawPageLines.push(lines);
        const charCount = lines.reduce((acc, l) => acc + l.joinedText.length, 0);
        if (charCount < 15) {
          unsupportedPages.push(pageNum);
        }
      } finally {
        page.cleanup();
      }
    }

    // Detect and strip repeated headers/footers on documents with >= 3 pages
    let strippedRepeatedHeadersFooters = false;
    if (pageCount >= 3) {
      const topCounts = new Map<string, number>();
      const bottomCounts = new Map<string, number>();

      for (const lines of rawPageLines) {
        if (lines.length === 0) continue;
        const topNorm = normalizeHeaderFooterLine(lines[0].joinedText);
        if (topNorm.length > 0 && topNorm.length <= 120) {
          topCounts.set(topNorm, (topCounts.get(topNorm) ?? 0) + 1);
        }
        const botNorm = normalizeHeaderFooterLine(
          lines[lines.length - 1].joinedText
        );
        if (botNorm.length > 0 && botNorm.length <= 120) {
          bottomCounts.set(botNorm, (bottomCounts.get(botNorm) ?? 0) + 1);
        }
      }

      const threshold = Math.ceil(pageCount * 0.6);
      const repeatedTops = new Set(
        [...topCounts.entries()]
          .filter(([, count]) => count >= threshold)
          .map(([k]) => k)
      );
      const repeatedBots = new Set(
        [...bottomCounts.entries()]
          .filter(([, count]) => count >= threshold)
          .map(([k]) => k)
      );

      for (const lines of rawPageLines) {
        if (
          lines.length > 1 &&
          repeatedTops.has(normalizeHeaderFooterLine(lines[0].joinedText))
        ) {
          lines.shift();
          strippedRepeatedHeadersFooters = true;
        }
        if (
          lines.length > 1 &&
          repeatedBots.has(
            normalizeHeaderFooterLine(lines[lines.length - 1].joinedText)
          )
        ) {
          lines.pop();
          strippedRepeatedHeadersFooters = true;
        }
      }
    }

    const pages: ExtractedPage[] = rawPageLines.map((lines, idx) => {
      const pageNumber = idx + 1;
      const blocks = buildBlocksFromLines(lines);
      const rawTextLength = lines.reduce((acc, l) => acc + l.joinedText.length, 0);
      return {
        pageNumber,
        blocks,
        rawTextLength,
        isScannedOrEmpty: rawTextLength < 15,
      };
    });

    const pagesWithText = pages.filter((p) => !p.isScannedOrEmpty);
    if (pagesWithText.length === 0) {
      throw new PermanentExtractionError(
        env.OCR_PROVIDER === 'none'
          ? 'Document contains no extractable text (empty or scanned image-only PDF). OCR is disabled; upload a text-searchable PDF or enable OCR.'
          : 'Document contains no extractable text even after OCR inspection.'
      );
    }

    const ocrStatus: OcrStatus =
      unsupportedPages.length > 0 ? 'UNSUPPORTED_SCANNED_PAGES' : 'NOT_NEEDED';

    return {
      extractor: 'pdfjs-dist',
      pageCount,
      pages,
      ocrStatus,
      unsupportedPages,
      strippedRepeatedHeadersFooters,
    };
  } finally {
    await pdf.destroy();
  }
}
