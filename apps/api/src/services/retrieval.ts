import { db } from "../config/database.js";
import { generateEmbedding } from "./embedding.js";

export type RetrievedSource = {
  sourceId: string;
  documentId: string;
  title: string;
  pageNumber: number;
  content: string;
  similarity: number;
};

export async function retrieveRelevantChunks(
  userId: string,
  question: string,
  documentIds: string[],
): Promise<RetrievedSource[]> {
  if (documentIds.length === 0) {
    return [];
  }

  const queryEmbedding = await generateEmbedding(question);

  const result = await db.query<RetrievedSource>(
    `SELECT
       c.id AS "sourceId",
       c.document_id AS "documentId",
       d.title,
       c.page_number AS "pageNumber",
       c.content,
       1 - (c.embedding <=> $1::extensions.vector) AS similarity
     FROM public.vl_chunks c
     JOIN public.vl_documents d
       ON d.id = c.document_id
     WHERE d.user_id = $2
       AND d.current_version_id = c.document_version_id
       AND d.id = ANY($3::uuid[])
       AND 1 - (c.embedding <=> $1::extensions.vector) >= 0.35
     ORDER BY c.embedding <=> $1::extensions.vector
     LIMIT 5`,
    [JSON.stringify(queryEmbedding), userId, documentIds],
  );

  return result.rows;
}
