import type { OcrStatus } from '@viraldocs/shared';

export interface ExtractedBlock {
  text: string;
  isTable: boolean;
  sectionHeading?: string;
}

export interface ExtractedPage {
  pageNumber: number;
  blocks: ExtractedBlock[];
  rawTextLength: number;
  isScannedOrEmpty: boolean;
}

export interface DocumentExtractionResult {
  extractor: 'pdfjs-dist' | 'mammoth';
  pageCount: number;
  pages: ExtractedPage[];
  ocrStatus: OcrStatus;
  unsupportedPages: number[];
  strippedRepeatedHeadersFooters: boolean;
}

export class PermanentExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentExtractionError';
  }
}
