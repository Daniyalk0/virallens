import "dotenv/config";
import { randomUUID } from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import multer from "multer";
import { checkDatabaseConnection, db } from "./config/database.js";
import { supabaseAdmin } from "./config/supabase.js";
import { requireAuth } from "./middleware/auth.js";
import { uploadPdf } from "./middleware/upload.js";
import { chunkPdfPages } from "./services/chunk.js";
import { generateEmbedding } from "./services/embedding.js";
import { extractPdfPages } from "./services/pdf.js";
import { z } from "zod";
import { generateAnswer } from "./services/answer.js";
import { retrieveRelevantChunks } from "./services/retrieval.js";

const app = express();

function serializeError(error: unknown, seen = new WeakSet<object>()): unknown {
  if (!(error instanceof Error)) {
    return error;
  }

  if (seen.has(error)) {
    return { name: error.name, message: error.message };
  }

  seen.add(error);

  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...(error.cause === undefined
      ? {}
      : { cause: serializeError(error.cause, seen) }),
  };
}

function logServerError(event: string, error: unknown) {
  console.error(
    JSON.stringify({
      level: "error",
      event,
      error: serializeError(error),
    }),
  );
}

app.use(helmet());
app.use(
  cors({
    origin: process.env.FRONTEND_URL ?? "http://localhost:3000",
  }),
);
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "ViralLens API" });
});

app.get("/api/documents", requireAuth, async (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const result = await db.query(
      `SELECT d.id,
              d.title,
              d.created_at,
              d.updated_at,
              d.current_version_id,
              v.original_filename,
              v.page_count,
              v.status,
              COUNT(c.id)::int AS chunk_count
       FROM public.vl_documents d
       LEFT JOIN public.vl_document_versions v
         ON v.id = d.current_version_id AND v.document_id = d.id
       LEFT JOIN public.vl_chunks c
         ON c.document_version_id = v.id AND c.document_id = d.id
       WHERE d.user_id = $1
       GROUP BY d.id, v.id
       ORDER BY d.created_at DESC`,
      [req.userId],
    );

    return res.json(result.rows);
  } catch {
    return res.status(500).json({ error: "Failed to fetch documents" });
  }
});

app.delete("/api/documents/:id", requireAuth, async (req, res) => {
  const userId = req.userId;
  const documentId = Array.isArray(req.params.id)
    ? req.params.id[0]
    : req.params.id;

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      documentId,
    )
  ) {
    return res.status(400).json({ error: "Invalid document ID" });
  }

  const client = await db.connect();
  let storagePaths: string[] = [];

  try {
    await client.query("BEGIN");

    // Verify ownership and lock the document row.
    const documentResult = await client.query(
      `SELECT id
       FROM public.vl_documents
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [documentId, userId],
    );

    if (documentResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Document not found" });
    }

    // Collect every version's original PDF path.
    const versionsResult = await client.query(
      `SELECT storage_path
       FROM public.vl_document_versions
       WHERE document_id = $1 AND user_id = $2`,
      [documentId, userId],
    );

    storagePaths = versionsResult.rows.map(
      (version: { storage_path: string }) => version.storage_path,
    );

    // Foreign-key cascades remove versions, chunks and mappings.
    await client.query(
      `DELETE FROM public.vl_documents
       WHERE id = $1 AND user_id = $2`,
      [documentId, userId],
    );

    await client.query("COMMIT");
  } catch {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction may already have ended.
    }

    return res.status(500).json({ error: "Failed to delete document" });
  } finally {
    client.release();
  }

  // Remove original PDFs after the database transaction succeeds.
  if (storagePaths.length > 0) {
    try {
      const { error } = await supabaseAdmin.storage
        .from("virallens-documents")
        .remove(storagePaths);

      if (error) {
        console.error(
          "Storage cleanup failed for deleted document:",
          documentId,
        );

        return res.status(500).json({
          error: "Document deleted, but PDF storage cleanup failed",
          documentDeleted: true,
          storageCleanupPending: true,
        });
      }
    } catch {
      console.error("Storage cleanup failed for deleted document:", documentId);

      return res.status(500).json({
        error: "Document deleted, but PDF storage cleanup failed",
        documentDeleted: true,
        storageCleanupPending: true,
      });
    }
  }

  return res.json({
    message: "Document deleted successfully",
    documentId,
  });
});

app.post(
  "/api/documents/:id/versions",
  requireAuth,
  uploadPdf,
  async (req, res) => {
    const userId = req.userId;
    const documentId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const file = req.file;

    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        documentId,
      )
    ) {
      return res.status(400).json({ error: "Invalid document ID" });
    }

    if (!file) {
      return res.status(400).json({ error: "A PDF file is required" });
    }

    try {
      const existing = await db.query(
        `SELECT id FROM public.vl_documents
         WHERE id = $1 AND user_id = $2`,
        [documentId, userId],
      );

      if (existing.rowCount === 0) {
        return res.status(404).json({ error: "Document not found" });
      }
    } catch {
      return res.status(500).json({ error: "Failed to verify document" });
    }

    if (!file.buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
      return res
        .status(400)
        .json({ error: "The uploaded file is not a valid PDF" });
    }

    let pages;
    try {
      pages = await extractPdfPages(file.buffer);
    } catch (error) {
      logServerError("documents.upload.pdf_extraction_failed", error);
      return res
        .status(400)
        .json({ error: "The uploaded file is not a valid PDF" });
    }

    const chunks = chunkPdfPages(pages);

    if (chunks.length === 0) {
      return res
        .status(422)
        .json({ error: "The PDF contains no extractable text" });
    }

    const embeddings: number[][] = [];

    try {
      for (const chunk of chunks) {
        embeddings.push(await generateEmbedding(chunk.content));
      }
    } catch {
      return res.status(500).json({ error: "Failed to process the PDF" });
    }

    const versionId = randomUUID();
    const storagePath = `${userId}/${documentId}/${versionId}.pdf`;
    const storage = supabaseAdmin.storage.from("virallens-documents");
    let storageUploaded = false;

    try {
      const { error: storageError } = await storage.upload(
        storagePath,
        file.buffer,
        {
          contentType: "application/pdf",
          upsert: false,
        },
      );

      if (storageError) {
        throw new Error("Storage upload failed");
      }

      storageUploaded = true;

      const client = await db.connect();

      try {
        await client.query("BEGIN");

        await client.query(
          `INSERT INTO public.vl_document_versions
             (id, document_id, user_id, original_filename, storage_path,
              file_size_bytes, page_count, status, completed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'ready', NOW())`,
          [
            versionId,
            documentId,
            userId,
            file.originalname,
            storagePath,
            file.size,
            pages.length,
          ],
        );

        for (let index = 0; index < chunks.length; index++) {
          const chunk = chunks[index];
          const embedding = embeddings[index];

          await client.query(
            `INSERT INTO public.vl_chunks
               (document_id, document_version_id, chunk_index,
                page_number, content, embedding)
             VALUES ($1, $2, $3, $4, $5, $6::extensions.vector)`,
            [
              documentId,
              versionId,
              index,
              chunk.pageNumber,
              chunk.content,
              JSON.stringify(embedding),
            ],
          );
        }

        const updated = await client.query(
          `UPDATE public.vl_documents
           SET current_version_id = $1, updated_at = NOW()
           WHERE id = $2 AND user_id = $3`,
          [versionId, documentId, userId],
        );

        if (updated.rowCount === 0) {
          throw new Error("Document no longer exists");
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }

      return res.status(201).json({
        documentId,
        versionId,
        pageCount: pages.length,
        chunkCount: chunks.length,
        message: "Document replaced successfully",
      });
    } catch {
      if (storageUploaded) {
        try {
          const { error: cleanupError } = await storage.remove([storagePath]);
          if (cleanupError) {
            console.error("Failed to clean up replacement PDF from storage");
          }
        } catch {
          console.error("Failed to clean up replacement PDF from storage");
        }
      }

      return res.status(500).json({ error: "Failed to replace document" });
    }
  },
);

app.post("/api/documents", requireAuth, uploadPdf, async (req, res) => {
  const userId = req.userId;
  const file = req.file;

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (!file) {
    return res.status(400).json({ error: "A PDF file is required" });
  }

  if (!file.buffer.subarray(0, 1024).includes(Buffer.from("%PDF-"))) {
    return res
      .status(400)
      .json({ error: "The uploaded file is not a valid PDF" });
  }

  let pages;
  try {
    pages = await extractPdfPages(file.buffer);
  } catch {
    return res
      .status(400)
      .json({ error: "The uploaded file is not a valid PDF" });
  }

  const chunks = chunkPdfPages(pages);
  if (chunks.length === 0) {
    return res
      .status(422)
      .json({ error: "The PDF contains no extractable text" });
  }

  const embeddings: number[][] = [];
  try {
    for (const chunk of chunks) {
      embeddings.push(await generateEmbedding(chunk.content));
    }
  } catch (error) {
    logServerError("documents.upload.embedding_failed", error);
    return res.status(500).json({ error: "Failed to process the PDF" });
  }

  const documentId = randomUUID();
  const versionId = randomUUID();
  const storagePath = `${userId}/${documentId}/${versionId}.pdf`;
  const title =
    file.originalname.replace(/\.pdf$/i, "").trim() || "Untitled document";
  const storage = supabaseAdmin.storage.from("virallens-documents");
  let storageUploaded = false;

  try {
    const { error: storageError } = await storage.upload(
      storagePath,
      file.buffer,
      {
        contentType: "application/pdf",
        upsert: false,
      },
    );

    if (storageError) {
      throw storageError;
    }
    storageUploaded = true;

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO public.vl_documents (id, user_id, title, current_version_id)
         VALUES ($1, $2, $3, NULL)`,
        [documentId, userId, title],
      );
      await client.query(
        `INSERT INTO public.vl_document_versions
           (id, document_id, user_id, original_filename, storage_path, file_size_bytes,
            page_count, status, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'ready', NOW())`,
        [
          versionId,
          documentId,
          userId,
          file.originalname,
          storagePath,
          file.size,
          pages.length,
        ],
      );

      for (let index = 0; index < chunks.length; index++) {
        const chunk = chunks[index];
        const embedding = embeddings[index];
        await client.query(
          `INSERT INTO public.vl_chunks
             (document_id, document_version_id, chunk_index, page_number, content, embedding)
           VALUES ($1, $2, $3, $4, $5, $6::extensions.vector)`,
          [
            documentId,
            versionId,
            index,
            chunk.pageNumber,
            chunk.content,
            JSON.stringify(embedding),
          ],
        );
      }

      await client.query(
        `UPDATE public.vl_documents
         SET current_version_id = $1, updated_at = NOW()
         WHERE id = $2 AND user_id = $3`,
        [versionId, documentId, userId],
      );
      await client.query("COMMIT");
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        logServerError("documents.upload.rollback_failed", rollbackError);
      }
      throw error;
    } finally {
      client.release();
    }

    return res.status(201).json({
      documentId,
      title,
      versionId,
      pageCount: pages.length,
      chunkCount: chunks.length,
    });
  } catch (error) {
    logServerError("documents.upload.failed", error);

    if (storageUploaded) {
      try {
        const { error: cleanupError } = await storage.remove([storagePath]);
        if (cleanupError) {
          logServerError("documents.upload.storage_cleanup_failed", cleanupError);
        }
      } catch (cleanupError) {
        logServerError("documents.upload.storage_cleanup_failed", cleanupError);
      }
    }

    return res.status(500).json({ error: "Failed to create document" });
  }
});

app.get("/api/conversations", requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT id, title, created_at, updated_at
       FROM public.vl_conversations
       WHERE user_id = $1
       ORDER BY updated_at DESC`,
      [req.userId],
    );

    return res.json({ conversations: result.rows });
  } catch (error) {
    next(error);
  }
});


app.get(
  "/api/conversations/:id/messages",
  requireAuth,
  async (req, res, next) => {
    try {
      const conversationId = req.params.id;

      if (
        typeof conversationId !== "string" ||
        !z.string().uuid().safeParse(conversationId).success
      ) {
        return res.status(400).json({ error: "Invalid conversation ID" });
      }

      const conversation = await db.query(
        `SELECT id
         FROM public.vl_conversations
         WHERE id = $1 AND user_id = $2`,
        [conversationId, req.userId],
      );

      if (conversation.rowCount === 0) {
        return res.status(404).json({ error: "Conversation not found" });
      }

      const result = await db.query(
        `SELECT id, role, content, citations, created_at
         FROM public.vl_messages
         WHERE conversation_id = $1 AND user_id = $2
         ORDER BY created_at ASC`,
        [conversationId, req.userId],
      );

      return res.json({ messages: result.rows });
    } catch (error) {
      next(error);
    }
  },
);

app.post("/api/conversations", requireAuth, async (req, res) => {
  const userId = req.userId;

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const schema = z.object({
    title: z.string().trim().min(1).max(100).optional(),
    documentIds: z.array(z.string().uuid()).min(1).max(20),
  });

  const parsed = schema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid conversation details" });
  }

  const { documentIds, title } = parsed.data;
  const uniqueDocumentIds = [...new Set(documentIds)];

  const client = await db.connect();

  try {
    const ownedDocuments = await client.query(
      `SELECT id FROM public.vl_documents
       WHERE user_id = $1 AND id = ANY($2::uuid[])`,
      [userId, uniqueDocumentIds],
    );

    if (ownedDocuments.rowCount !== uniqueDocumentIds.length) {
      return res.status(404).json({
        error: "One or more documents were not found",
      });
    }

    await client.query("BEGIN");

    const conversationResult = await client.query(
      `INSERT INTO public.vl_conversations (user_id, title)
       VALUES ($1, $2)
       RETURNING id, title, created_at`,
      [userId, title?.trim() || "New conversation"],
    );

    const conversation = conversationResult.rows[0];

    for (const documentId of uniqueDocumentIds) {
      await client.query(
        `INSERT INTO public.vl_conversation_documents
           (conversation_id, document_id, user_id)
         VALUES ($1, $2, $3)`,
        [conversation.id, documentId, userId],
      );
    }

    await client.query("COMMIT");

    return res.status(201).json({
      ...conversation,
      documentIds: uniqueDocumentIds,
    });
  } catch {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: "Failed to create conversation" });
  } finally {
    client.release();
  }
});



app.post("/api/conversations/:id/messages", requireAuth, async (req, res) => {
  const userId = req.userId;
  const conversationId = Array.isArray(req.params.id)
    ? req.params.id[0]
    : req.params.id;

  if (!userId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (!z.string().uuid().safeParse(conversationId).success) {
    return res.status(400).json({ error: "Invalid conversation ID" });
  }

  const parsed = z
    .object({
      question: z.string().trim().min(1).max(5000),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ error: "A valid question is required" });
  }

  try {
    const conversationResult = await db.query(
      `SELECT id
         FROM public.vl_conversations
         WHERE id = $1 AND user_id = $2`,
      [conversationId, userId],
    );

    if (conversationResult.rowCount === 0) {
      return res.status(404).json({ error: "Conversation not found" });
    }

    const documentsResult = await db.query(
      `SELECT document_id
         FROM public.vl_conversation_documents
         WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId],
    );

    const documentIds = documentsResult.rows.map(
      (row: { document_id: string }) => row.document_id,
    );

    if (documentIds.length === 0) {
      return res.status(400).json({
        error: "No documents are attached to this conversation",
      });
    }

    const question = parsed.data.question;

    const retrieved = await retrieveRelevantChunks(
      userId,
      question,
      documentIds,
    );

    const sources = retrieved.map((source, index) => ({
      ...source,
      chunkId: source.sourceId,
      sourceId: `S${index + 1}`,
    }));

    const answer = await generateAnswer(question, sources);

    const validSourceIds = new Set(sources.map((source) => source.sourceId));

    const citedIds = [...new Set(answer.match(/\[S\d+\]/g) ?? [])];

    const validCitations = citedIds.filter((id) =>
      validSourceIds.has(id.slice(1, -1)),
    );

    const safeAnswer = answer.replace(/\[S\d+\]/g, (citation) =>
      validCitations.includes(citation) ? citation : "",
    );

    const citations = validCitations.map((id) => {
      const source = sources.find((item) => item.sourceId === id.slice(1, -1))!;

      return {
        chunkId: source.chunkId,
        documentId: source.documentId,
        documentName: source.title,
        pageNumber: source.pageNumber,
      };
    });

    const client = await db.connect();

    try {
      await client.query("BEGIN");

      await client.query(
        `INSERT INTO public.vl_messages
             (conversation_id, user_id, role, content)
           VALUES ($1, $2, 'user', $3)`,
        [conversationId, userId, question],
      );

      await client.query(
        `INSERT INTO public.vl_messages
             (conversation_id, user_id, role, content, citations)
           VALUES ($1, $2, 'assistant', $3, $4::jsonb)`,
        [conversationId, userId, safeAnswer, JSON.stringify(citations)],
      );

      await client.query(
        `UPDATE public.vl_conversations
           SET updated_at = NOW()
           WHERE id = $1 AND user_id = $2`,
        [conversationId, userId],
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    return res.status(200).json({
      question,
      answer: safeAnswer,
      citations,
    });
  } catch (error) {
    console.error("Chat error:", error);
    return res.status(500).json({ error: "Failed to generate answer" });
  }
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({
        error:
          status === 413
            ? "PDF file exceeds the 10 MB limit"
            : "Invalid PDF upload",
      });
    }

    if (
      error instanceof Error &&
      error.message === "Only PDF files are allowed"
    ) {
      return res.status(400).json({ error: "Only PDF files are allowed" });
    }

    logServerError("api.unhandled_request", error);
    return res.status(500).json({ error: "Internal server error" });
  },
);

const port = Number(process.env.PORT ?? 4000);

async function startServer() {
  try {
    await checkDatabaseConnection();

    app.listen(port, () => {
      console.log(`ViralLens API listening on port ${port}`);
    });
  } catch (error) {
    console.error(
      "Failed to connect to database:",
      error instanceof Error ? error.message : "Unknown error",
    );
    await db.end();
    process.exit(1);
  }
}

void startServer();
