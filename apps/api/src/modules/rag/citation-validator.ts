import type { StructuredLLMResponse } from '@viraldocs/shared';
import type { RetrievedChunk } from './retrieval.service.js';

export interface ValidatedCitation {
  citationIndex: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  documentVersionId: string;
  versionNumber: number;
  pageNumber: number;
  chunkIndex: number;
  excerpt: string;
  similarityScore: number;
}

export interface ValidatedAnswerResult {
  answer: string;
  abstained: boolean;
  citations: ValidatedCitation[];
}

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function resolveGroundedExcerpt(
  claimedExcerpt: string,
  chunkContent: string
): string {
  const normChunk = normalizeForMatch(chunkContent);
  const normClaim = normalizeForMatch(claimedExcerpt);

  if (normClaim.length >= 12 && normChunk.includes(normClaim)) {
    return claimedExcerpt.trim().slice(0, 500);
  }

  // If the LLM paraphrased slightly, find the highest-overlap sentence from the real chunk
  const claimWords = new Set(
    normClaim
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
  const sentences = chunkContent
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let bestSentence = sentences[0] ?? chunkContent.slice(0, 320);
  let bestScore = -1;

  for (const s of sentences) {
    const lower = s.toLowerCase();
    let score = 0;
    for (const w of claimWords) {
      if (lower.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSentence = s;
    }
  }

  return bestSentence.slice(0, 500);
}

const ABSTENTION_BOILERPLATE_TERMS = new Set([
  'cannot', 'reliably', 'answer', 'question', 'uploaded', 'document',
  'documents', 'supplied', 'because', 'sufficient', 'sufficiently',
  'relevant', 'supporting', 'evidence', 'found', 'missing', 'information',
  'only', 'shows', 'chunk', 'chunks', 'passages', 'details', 'unable',
  'present', 'provided', 'context', 'available', 'verify', 'verified',
]);

function extractDistinctiveTerms(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 3 &&
        !ABSTENTION_BOILERPLATE_TERMS.has(t)
    );
  return [...new Set(tokens)];
}

function findOverlappingFallbackCitations(
  answer: string,
  retrievedChunks: RetrievedChunk[]
): ValidatedCitation[] {
  const answerTerms = extractDistinctiveTerms(answer);
  if (answerTerms.length < 2) return [];

  const matched: Array<{ chunk: RetrievedChunk; hits: number }> = [];
  for (const chunk of retrievedChunks) {
    const lowerContent = chunk.content.toLowerCase();
    let hits = 0;
    for (const term of answerTerms) {
      if (lowerContent.includes(term)) {
        hits += 1;
      }
    }
    if (hits >= 2) {
      matched.push({ chunk, hits });
    }
  }

  matched.sort(
    (a, b) =>
      b.hits - a.hits || b.chunk.similarityScore - a.chunk.similarityScore
  );

  return matched.slice(0, 3).map((item, idx) => ({
    citationIndex: idx + 1,
    chunkId: item.chunk.chunkId,
    documentId: item.chunk.documentId,
    documentTitle: item.chunk.documentTitle,
    documentVersionId: item.chunk.documentVersionId,
    versionNumber: item.chunk.versionNumber,
    pageNumber: item.chunk.pageNumber,
    chunkIndex: item.chunk.chunkIndex,
    excerpt: resolveGroundedExcerpt(answer, item.chunk.content),
    similarityScore: item.chunk.similarityScore,
  }));
}

/**
 * Verifies every citation returned by the LLM against the actual retrieved chunks.
 * - Drops any citation referencing a non-retrieved chunkId or mismatched documentId.
 * - Binds authoritative documentId, versionId, pageNumber, and similarityScore from DB chunks.
 * - Preserves verified reference citations even on partial-evidence abstentions when the
 *   answer cites or references facts from retrieved chunks.
 * - Forces abstention if a non-abstained answer has zero valid citations.
 */
export function validateCitationsAgainstChunks(
  llmResponse: StructuredLLMResponse,
  retrievedChunks: RetrievedChunk[]
): ValidatedAnswerResult {
  if (retrievedChunks.length === 0) {
    return {
      answer:
        'I cannot reliably answer this question from the uploaded documents because no sufficiently relevant evidence was found.',
      abstained: true,
      citations: [],
    };
  }

  const chunkMap = new Map<string, RetrievedChunk>();
  for (const chunk of retrievedChunks) {
    chunkMap.set(chunk.chunkId, chunk);
  }

  const validated: ValidatedCitation[] = [];
  const seenChunkIds = new Set<string>();

  for (const claim of llmResponse.citations) {
    const authoritativeChunk = chunkMap.get(claim.chunkId);
    if (!authoritativeChunk) {
      // Reject fabricated or unretrieved chunkId
      continue;
    }
    if (
      claim.documentId &&
      claim.documentId !== authoritativeChunk.documentId
    ) {
      // Reject cross-document citation spoofing
      continue;
    }
    if (seenChunkIds.has(authoritativeChunk.chunkId)) {
      continue;
    }
    seenChunkIds.add(authoritativeChunk.chunkId);

    validated.push({
      citationIndex: validated.length + 1,
      chunkId: authoritativeChunk.chunkId,
      documentId: authoritativeChunk.documentId,
      documentTitle: authoritativeChunk.documentTitle,
      documentVersionId: authoritativeChunk.documentVersionId,
      versionNumber: authoritativeChunk.versionNumber,
      pageNumber: authoritativeChunk.pageNumber,
      chunkIndex: authoritativeChunk.chunkIndex,
      excerpt: resolveGroundedExcerpt(claim.excerpt, authoritativeChunk.content),
      similarityScore: authoritativeChunk.similarityScore,
    });
  }

  if (llmResponse.abstained) {
    const answerText = llmResponse.answer.trim();
    const citations =
      validated.length > 0
        ? validated
        : findOverlappingFallbackCitations(answerText, retrievedChunks);

    return {
      answer: answerText,
      abstained: true,
      citations,
    };
  }

  if (validated.length === 0) {
    return {
      answer:
        'I cannot reliably answer this question from the uploaded documents because no verifiable source citation could be grounded in the retrieved passages.',
      abstained: true,
      citations: [],
    };
  }

  return {
    answer: llmResponse.answer.trim(),
    abstained: false,
    citations: validated,
  };
}
