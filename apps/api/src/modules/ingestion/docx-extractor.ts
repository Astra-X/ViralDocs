import mammoth from 'mammoth';
import {
  PermanentExtractionError,
  type DocumentExtractionResult,
  type ExtractedBlock,
  type ExtractedPage,
} from './extraction.types.js';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(strong|b|em|i|u|span|a|code)[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

function htmlTableToMarkdown(tableHtml: string): string {
  const rowMatches = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rows: string[][] = [];

  for (const rowMatch of rowMatches) {
    const cellMatches = [
      ...rowMatch[1].matchAll(/<(t[hd])[^>]*>([\s\S]*?)<\/\1>/gi),
    ];
    const cells = cellMatches.map((m) =>
      stripTags(m[2]).replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim()
    );
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const padded = rows.map((r) => [
    ...r,
    ...Array(Math.max(0, colCount - r.length)).fill(''),
  ]);

  const header = `| ${padded[0].join(' | ')} |`;
  const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = padded.slice(1).map((r) => `| ${r.join(' | ')} |`);
  return [header, sep, ...body].join('\n');
}

function parseDocxHtmlBlocks(html: string): ExtractedBlock[] {
  const blocks: ExtractedBlock[] = [];
  const tokenRegex =
    /(<table[^>]*>[\s\S]*?<\/table>)|(<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>)|(<p[^>]*>[\s\S]*?<\/p>)|(<li[^>]*>[\s\S]*?<\/li>)/gi;

  let currentHeading: string | undefined;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(html)) !== null) {
    if (match[1]) {
      const md = htmlTableToMarkdown(match[1]);
      if (md) {
        blocks.push({
          text: md,
          isTable: true,
          sectionHeading: currentHeading,
        });
      }
    } else if (match[2]) {
      const heading = stripTags(match[2]);
      if (heading) {
        currentHeading = heading;
        blocks.push({
          text: `## ${heading}`,
          isTable: false,
          sectionHeading: currentHeading,
        });
      }
    } else if (match[3]) {
      const para = stripTags(match[3]);
      if (para) {
        blocks.push({
          text: para,
          isTable: false,
          sectionHeading: currentHeading,
        });
      }
    } else if (match[4]) {
      const li = stripTags(match[4]);
      if (li) {
        blocks.push({
          text: `- ${li}`,
          isTable: false,
          sectionHeading: currentHeading,
        });
      }
    }
  }

  return blocks;
}

const VIRTUAL_PAGE_CHAR_BUDGET = 3200;

/**
 * Extracts structured blocks (headings, paragraphs, lists, and Markdown tables)
 * from a DOCX archive and partitions them into deterministic virtual pages so
 * citation page references remain stable and navigable.
 */
export async function extractDocxDocument(
  buffer: Buffer
): Promise<DocumentExtractionResult> {
  if (buffer.length === 0) {
    throw new PermanentExtractionError('DOCX file is empty.');
  }

  let html = '';
  try {
    const result = await mammoth.convertToHtml({ buffer });
    html = result.value ?? '';
  } catch (err) {
    throw new PermanentExtractionError(
      `Unable to parse DOCX file (corrupted or invalid archive): ${
        err instanceof Error ? err.message : 'Parse error'
      }`
    );
  }

  let blocks = parseDocxHtmlBlocks(html);
  if (blocks.length === 0) {
    const fallback = await mammoth.extractRawText({ buffer });
    const text = (fallback.value ?? '').trim();
    if (text) {
      blocks = text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => ({ text: p, isTable: false }));
    }
  }

  if (blocks.length === 0) {
    throw new PermanentExtractionError(
      'DOCX document contains no extractable text.'
    );
  }

  // Group blocks into virtual pages of ~3200 chars without splitting a single block
  const pages: ExtractedPage[] = [];
  let currentBlocks: ExtractedBlock[] = [];
  let currentChars = 0;

  for (const block of blocks) {
    if (
      currentBlocks.length > 0 &&
      currentChars + block.text.length > VIRTUAL_PAGE_CHAR_BUDGET
    ) {
      pages.push({
        pageNumber: pages.length + 1,
        blocks: currentBlocks,
        rawTextLength: currentChars,
        isScannedOrEmpty: false,
      });
      currentBlocks = [];
      currentChars = 0;
    }
    currentBlocks.push(block);
    currentChars += block.text.length;
  }

  if (currentBlocks.length > 0) {
    pages.push({
      pageNumber: pages.length + 1,
      blocks: currentBlocks,
      rawTextLength: currentChars,
      isScannedOrEmpty: false,
    });
  }

  return {
    extractor: 'mammoth',
    pageCount: pages.length,
    pages,
    ocrStatus: 'NOT_NEEDED',
    unsupportedPages: [],
    strippedRepeatedHeadersFooters: false,
  };
}
