import type { DocumentExtractionResult, ExtractedBlock } from './extraction.types.js';

export interface ChunkerOptions {
  targetTokens: number;
  overlapTokens: number;
  sourceFilename: string;
}

export interface DocumentChunkDraft {
  pageNumber: number;
  chunkIndex: number;
  sourceFilename: string;
  content: string;
  tokenCount: number;
  isTable: boolean;
  extractionMetadata: {
    extractor: 'pdfjs-dist' | 'mammoth';
    isTable: boolean;
    charCount: number;
    sectionHeading?: string;
    strippedRepeatedHeadersFooters: boolean;
  };
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const charEstimate = Math.ceil(text.length / 4);
  return Math.max(1, Math.ceil((wordCount * 1.3 + charEstimate) / 2));
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitTableIntoChunks(
  tableText: string,
  targetTokens: number
): string[] {
  const lines = tableText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 2 || estimateTokens(tableText) <= targetTokens) {
    return [tableText];
  }

  const headerLines = lines.slice(0, 2);
  const bodyLines = lines.slice(2);
  const headerPrefix = headerLines.join('\n');
  const headerTokens = estimateTokens(headerPrefix);

  const chunks: string[] = [];
  let currentRows: string[] = [];
  let currentTokens = headerTokens;

  for (const row of bodyLines) {
    const rowTokens = estimateTokens(row);
    if (
      currentRows.length > 0 &&
      currentTokens + rowTokens > targetTokens
    ) {
      chunks.push([headerPrefix, ...currentRows].join('\n'));
      currentRows = [];
      currentTokens = headerTokens;
    }
    currentRows.push(row);
    currentTokens += rowTokens;
  }

  if (currentRows.length > 0) {
    chunks.push([headerPrefix, ...currentRows].join('\n'));
  }

  return chunks;
}

function splitProseIntoChunks(
  text: string,
  targetTokens: number,
  overlapTokens: number
): string[] {
  const normalized = normalizeWhitespace(text);
  if (!normalized) return [];
  if (estimateTokens(normalized) <= targetTokens) {
    return [normalized];
  }

  // Split by sentences/paragraphs first, falling back to word windows for very long runs
  const units = normalized
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((u) => u.trim())
    .filter(Boolean);

  const expandedUnits: string[] = [];
  for (const unit of units) {
    if (estimateTokens(unit) <= targetTokens) {
      expandedUnits.push(unit);
    } else {
      const words = unit.split(/\s+/);
      const maxWords = Math.max(40, Math.floor(targetTokens * 0.7));
      for (let i = 0; i < words.length; i += maxWords) {
        expandedUnits.push(words.slice(i, i + maxWords).join(' '));
      }
    }
  }

  const chunks: string[] = [];
  let currentUnits: string[] = [];
  let currentTokens = 0;

  for (const unit of expandedUnits) {
    const unitTokens = estimateTokens(unit);
    if (
      currentUnits.length > 0 &&
      currentTokens + unitTokens > targetTokens
    ) {
      chunks.push(currentUnits.join(' ').trim());

      // Carry overlap tail from previous chunk
      const overlapUnits: string[] = [];
      let overlapAcc = 0;
      for (let i = currentUnits.length - 1; i >= 0; i--) {
        const candidate = currentUnits[i];
        const t = estimateTokens(candidate);
        if (overlapAcc + t > overlapTokens && overlapUnits.length > 0) {
          break;
        }
        overlapUnits.unshift(candidate);
        overlapAcc += t;
        if (overlapAcc >= overlapTokens) break;
      }

      currentUnits = [...overlapUnits, unit];
      currentTokens = estimateTokens(currentUnits.join(' '));
    } else {
      currentUnits.push(unit);
      currentTokens += unitTokens;
    }
  }

  if (currentUnits.length > 0) {
    const finalChunk = currentUnits.join(' ').trim();
    if (finalChunk && chunks[chunks.length - 1] !== finalChunk) {
      chunks.push(finalChunk);
    }
  }

  return chunks;
}

/**
 * Chunks extracted pages while strictly preserving page boundaries (never merging
 * unrelated pages) and keeping table headers attached to split table row chunks.
 */
export function chunkExtractedDocument(
  extraction: DocumentExtractionResult,
  options: ChunkerOptions
): DocumentChunkDraft[] {
  const drafts: DocumentChunkDraft[] = [];
  let chunkIndex = 0;

  for (const page of extraction.pages) {
    if (page.isScannedOrEmpty || page.blocks.length === 0) {
      continue;
    }

    // Group adjacent non-table blocks within the SAME page only,
    // while keeping table blocks separate so tables stay intact.
    const segments: Array<{
      isTable: boolean;
      text: string;
      sectionHeading?: string;
    }> = [];

    let proseBuffer: ExtractedBlock[] = [];
    const flushProse = () => {
      if (proseBuffer.length === 0) return;
      segments.push({
        isTable: false,
        text: proseBuffer.map((b) => b.text).join('\n\n'),
        sectionHeading: proseBuffer.find((b) => b.sectionHeading)?.sectionHeading,
      });
      proseBuffer = [];
    };

    for (const block of page.blocks) {
      if (block.isTable) {
        flushProse();
        segments.push({
          isTable: true,
          text: block.text,
          sectionHeading: block.sectionHeading,
        });
      } else {
        proseBuffer.push(block);
      }
    }
    flushProse();

    for (const segment of segments) {
      const pieces = segment.isTable
        ? splitTableIntoChunks(segment.text, options.targetTokens)
        : splitProseIntoChunks(
            segment.text,
            options.targetTokens,
            options.overlapTokens
          );

      for (const piece of pieces) {
        const cleaned = normalizeWhitespace(piece);
        if (!cleaned) continue;

        drafts.push({
          pageNumber: page.pageNumber,
          chunkIndex,
          sourceFilename: options.sourceFilename,
          content: cleaned,
          tokenCount: estimateTokens(cleaned),
          isTable: segment.isTable,
          extractionMetadata: {
            extractor: extraction.extractor,
            isTable: segment.isTable,
            charCount: cleaned.length,
            ...(segment.sectionHeading
              ? { sectionHeading: segment.sectionHeading }
              : {}),
            strippedRepeatedHeadersFooters:
              extraction.strippedRepeatedHeadersFooters,
          },
        });
        chunkIndex += 1;
      }
    }
  }

  return drafts;
}
