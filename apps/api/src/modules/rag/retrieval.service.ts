import { env } from '../../config/env.js';
import { withTenantDb } from '../../db/prisma.js';
import { formatPgVectorLiteral } from '../ai/embedding.service.js';
import type { EmbeddingProvider } from '../ai/embedding.types.js';

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  documentVersionId: string;
  versionNumber: number;
  sourceFilename: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  tokenCount: number;
  isTable: boolean;
  semanticScore: number;
  lexicalScore: number;
  similarityScore: number;
}

export interface RetrievalOptions {
  userId: string;
  query: string;
  documentIds?: string[];
  topK?: number;
  minRelevanceScore?: number;
  maxContextTokens?: number;
}

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  totalCandidatesEvaluated: number;
  hasActiveDocuments: boolean;
}

const QUERY_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'could', 'did',
  'do', 'does', 'for', 'from', 'how', 'in', 'is', 'it', 'of', 'on', 'or',
  'should', 'that', 'the', 'these', 'this', 'those', 'to', 'was', 'were',
  'what', 'when', 'where', 'which', 'who', 'why', 'will', 'with', 'would',
]);

function buildSafeLexicalTsQuery(queryText: string): string {
  const tokens = queryText
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !QUERY_STOP_WORDS.has(t));

  const unique = [...new Set(tokens)].slice(0, 16);
  if (unique.length === 0) {
    return '';
  }
  return unique.join(' | ');
}

export class RetrievalService {
  constructor(private readonly embeddingProvider: EmbeddingProvider) {}

  async retrieve(options: RetrievalOptions): Promise<RetrievalResult> {
    const topK = options.topK ?? env.RAG_TOP_K;
    const minScore = options.minRelevanceScore ?? env.RAG_MIN_RELEVANCE_SCORE;
    const maxContextTokens =
      options.maxContextTokens ?? env.RAG_MAX_CONTEXT_TOKENS;
    const semanticWeight = env.RAG_HYBRID_SEMANTIC_WEIGHT;
    const lexicalWeight = env.RAG_HYBRID_LEXICAL_WEIGHT;

    const trimmedQuery = options.query.trim();
    if (!trimmedQuery) {
      return {
        chunks: [],
        totalCandidatesEvaluated: 0,
        hasActiveDocuments: false,
      };
    }

    const queryEmbedding = await this.embeddingProvider.embedQuery(trimmedQuery);
    const vectorLiteral = formatPgVectorLiteral(queryEmbedding);
    const lexicalTsQuery = buildSafeLexicalTsQuery(trimmedQuery);
    const scopedDocIds =
      options.documentIds && options.documentIds.length > 0
        ? options.documentIds
        : null;

    const candidateLimit = Math.max(topK * 3, 24);

    const { hasActiveDocuments, rows } = await withTenantDb(
      options.userId,
      async (tx) => {
        const activeCount = await tx.document.count({
          where: {
            userId: options.userId,
            currentVersionId: { not: null },
            ...(scopedDocIds ? { id: { in: scopedDocIds } } : {}),
          },
        });

        if (activeCount === 0) {
          return { hasActiveDocuments: false, rows: [] };
        }

        const rawRows = scopedDocIds
          ? await tx.$queryRaw<
              Array<{
                chunk_id: string;
                document_id: string;
                document_title: string;
                document_version_id: string;
                version_number: number;
                source_filename: string;
                page_number: number;
                chunk_index: number;
                content: string;
                token_count: number;
                is_table: boolean;
                semantic_score: number;
                lexical_rank: number;
              }>
            >`
              SELECT
                c."id"::text AS chunk_id,
                c."document_id"::text AS document_id,
                d."title" AS document_title,
                c."document_version_id"::text AS document_version_id,
                v."version_number" AS version_number,
                c."source_filename" AS source_filename,
                c."page_number" AS page_number,
                c."chunk_index" AS chunk_index,
                c."content" AS content,
                c."token_count" AS token_count,
                c."is_table" AS is_table,
                GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector))::double precision AS semantic_score,
                CASE
                  WHEN ${lexicalTsQuery} = '' THEN 0.0
                  ELSE COALESCE(
                    ts_rank_cd(
                      c."search_vector",
                      to_tsquery('english', ${lexicalTsQuery})
                    ),
                    0.0
                  )
                END::double precision AS lexical_rank
              FROM "document_chunks" c
              INNER JOIN "document_versions" v
                ON v."id" = c."document_version_id"
              INNER JOIN "documents" d
                ON d."id" = c."document_id"
              WHERE c."user_id" = ${options.userId}::uuid
                AND d."user_id" = ${options.userId}::uuid
                AND v."user_id" = ${options.userId}::uuid
                AND v."is_active" = true
                AND v."status" = 'READY'
                AND d."current_version_id" = v."id"
                AND c."embedding" IS NOT NULL
                AND c."document_id" = ANY(${scopedDocIds}::uuid[])
              ORDER BY GREATEST(
                GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector)),
                ${semanticWeight}::double precision * GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector))
                + ${lexicalWeight}::double precision * (
                  CASE
                    WHEN ${lexicalTsQuery} = '' THEN 0.0
                    ELSE COALESCE(ts_rank_cd(c."search_vector", to_tsquery('english', ${lexicalTsQuery})), 0.0)
                  END
                  / (
                    CASE
                      WHEN ${lexicalTsQuery} = '' THEN 0.0
                      ELSE COALESCE(ts_rank_cd(c."search_vector", to_tsquery('english', ${lexicalTsQuery})), 0.0)
                    END + 0.25
                  )
                )
              ) DESC
              LIMIT ${candidateLimit}
            `
          : await tx.$queryRaw<
              Array<{
                chunk_id: string;
                document_id: string;
                document_title: string;
                document_version_id: string;
                version_number: number;
                source_filename: string;
                page_number: number;
                chunk_index: number;
                content: string;
                token_count: number;
                is_table: boolean;
                semantic_score: number;
                lexical_rank: number;
              }>
            >`
              SELECT
                c."id"::text AS chunk_id,
                c."document_id"::text AS document_id,
                d."title" AS document_title,
                c."document_version_id"::text AS document_version_id,
                v."version_number" AS version_number,
                c."source_filename" AS source_filename,
                c."page_number" AS page_number,
                c."chunk_index" AS chunk_index,
                c."content" AS content,
                c."token_count" AS token_count,
                c."is_table" AS is_table,
                GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector))::double precision AS semantic_score,
                CASE
                  WHEN ${lexicalTsQuery} = '' THEN 0.0
                  ELSE COALESCE(
                    ts_rank_cd(
                      c."search_vector",
                      to_tsquery('english', ${lexicalTsQuery})
                    ),
                    0.0
                  )
                END::double precision AS lexical_rank
              FROM "document_chunks" c
              INNER JOIN "document_versions" v
                ON v."id" = c."document_version_id"
              INNER JOIN "documents" d
                ON d."id" = c."document_id"
              WHERE c."user_id" = ${options.userId}::uuid
                AND d."user_id" = ${options.userId}::uuid
                AND v."user_id" = ${options.userId}::uuid
                AND v."is_active" = true
                AND v."status" = 'READY'
                AND d."current_version_id" = v."id"
                AND c."embedding" IS NOT NULL
              ORDER BY GREATEST(
                GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector)),
                ${semanticWeight}::double precision * GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector))
                + ${lexicalWeight}::double precision * (
                  CASE
                    WHEN ${lexicalTsQuery} = '' THEN 0.0
                    ELSE COALESCE(ts_rank_cd(c."search_vector", to_tsquery('english', ${lexicalTsQuery})), 0.0)
                  END
                  / (
                    CASE
                      WHEN ${lexicalTsQuery} = '' THEN 0.0
                      ELSE COALESCE(ts_rank_cd(c."search_vector", to_tsquery('english', ${lexicalTsQuery})), 0.0)
                    END + 0.25
                  )
                )
              ) DESC
              LIMIT ${candidateLimit}
            `;

        return { hasActiveDocuments: true, rows: rawRows };
      }
    );

    if (!hasActiveDocuments) {
      return {
        chunks: [],
        totalCandidatesEvaluated: 0,
        hasActiveDocuments: false,
      };
    }

    const scored: RetrievedChunk[] = rows.map((row) => {
      const semanticScore = Math.max(0, Math.min(1, Number(row.semantic_score) || 0));
      const rawLex = Math.max(0, Number(row.lexical_rank) || 0);
      const lexicalScore = rawLex > 0 ? rawLex / (rawLex + 0.25) : 0;
      const hybridScore =
        semanticWeight * semanticScore + lexicalWeight * lexicalScore;
      // Avoid penalizing pure semantic matches when exact query terms are absent (e.g. synonyms/acronyms).
      const similarityScore =
        lexicalScore > 0 ? Math.max(semanticScore, hybridScore) : semanticScore;

      return {
        chunkId: row.chunk_id,
        documentId: row.document_id,
        documentTitle: row.document_title,
        documentVersionId: row.document_version_id,
        versionNumber: row.version_number,
        sourceFilename: row.source_filename,
        pageNumber: row.page_number,
        chunkIndex: row.chunk_index,
        content: row.content,
        tokenCount: row.token_count,
        isTable: row.is_table,
        semanticScore,
        lexicalScore,
        similarityScore,
      };
    });

    // Enforce relevance threshold and context token budget
    const relevant = scored.filter((c) => c.similarityScore >= minScore);
    const selected: RetrievedChunk[] = [];
    const selectedIds = new Set<string>();
    let usedTokens = 0;

    for (const chunk of relevant) {
      if (selected.length >= topK) break;
      if (selected.length > 0 && usedTokens + chunk.tokenCount > maxContextTokens) {
        continue;
      }
      selected.push(chunk);
      selectedIds.add(chunk.chunkId);
      usedTokens += chunk.tokenCount;
    }

    // Expand immediate continuation chunks (chunkIndex + 1) for top relevant hits
    // so lists/tables/sections split across page or chunk boundaries stay complete.
    if (selected.length > 0) {
      const scoredByVersionAndIdx = new Map<string, RetrievedChunk>();
      for (const s of scored) {
        scoredByVersionAndIdx.set(`${s.documentVersionId}:${s.chunkIndex}`, s);
      }

      const missingNeighbors: Array<{ versionId: string; chunkIndex: number }> = [];
      const neighborCandidates: RetrievedChunk[] = [];

      for (const anchor of selected.slice(0, 3)) {
        const nextIdx = anchor.chunkIndex + 1;
        const key = `${anchor.documentVersionId}:${nextIdx}`;
        const cached = scoredByVersionAndIdx.get(key);
        if (cached) {
          if (!selectedIds.has(cached.chunkId)) {
            neighborCandidates.push(cached);
          }
        } else {
          missingNeighbors.push({
            versionId: anchor.documentVersionId,
            chunkIndex: nextIdx,
          });
        }
      }

      if (missingNeighbors.length > 0) {
        const fetchedNeighbors = await withTenantDb(options.userId, async (tx) => {
          const out: RetrievedChunk[] = [];
          for (const target of missingNeighbors) {
            const rowsFound = await tx.$queryRaw<
              Array<{
                chunk_id: string;
                document_id: string;
                document_title: string;
                document_version_id: string;
                version_number: number;
                source_filename: string;
                page_number: number;
                chunk_index: number;
                content: string;
                token_count: number;
                is_table: boolean;
                semantic_score: number;
              }>
            >`
              SELECT
                c."id"::text AS chunk_id,
                c."document_id"::text AS document_id,
                d."title" AS document_title,
                c."document_version_id"::text AS document_version_id,
                v."version_number" AS version_number,
                c."source_filename" AS source_filename,
                c."page_number" AS page_number,
                c."chunk_index" AS chunk_index,
                c."content" AS content,
                c."token_count" AS token_count,
                c."is_table" AS is_table,
                GREATEST(0.0, 1.0 - (c."embedding" <=> ${vectorLiteral}::vector))::double precision AS semantic_score
              FROM "document_chunks" c
              INNER JOIN "document_versions" v
                ON v."id" = c."document_version_id"
              INNER JOIN "documents" d
                ON d."id" = c."document_id"
              WHERE c."user_id" = ${options.userId}::uuid
                AND d."user_id" = ${options.userId}::uuid
                AND v."user_id" = ${options.userId}::uuid
                AND v."is_active" = true
                AND v."status" = 'READY'
                AND d."current_version_id" = v."id"
                AND c."document_version_id" = ${target.versionId}::uuid
                AND c."chunk_index" = ${target.chunkIndex}
              LIMIT 1
            `;
            for (const row of rowsFound) {
              const sem = Math.max(0, Math.min(1, Number(row.semantic_score) || 0));
              out.push({
                chunkId: row.chunk_id,
                documentId: row.document_id,
                documentTitle: row.document_title,
                documentVersionId: row.document_version_id,
                versionNumber: row.version_number,
                sourceFilename: row.source_filename,
                pageNumber: row.page_number,
                chunkIndex: row.chunk_index,
                content: row.content,
                tokenCount: row.token_count,
                isTable: row.is_table,
                semanticScore: sem,
                lexicalScore: 0,
                similarityScore: sem,
              });
            }
          }
          return out;
        });

        neighborCandidates.push(...fetchedNeighbors);
      }

      for (const neighbor of neighborCandidates) {
        if (selectedIds.has(neighbor.chunkId)) continue;
        if (usedTokens + neighbor.tokenCount > maxContextTokens) continue;
        selected.push(neighbor);
        selectedIds.add(neighbor.chunkId);
        usedTokens += neighbor.tokenCount;
      }
    }

    return {
      chunks: selected,
      totalCandidatesEvaluated: rows.length,
      hasActiveDocuments: true,
    };
  }
}
