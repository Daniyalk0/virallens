import { GoogleGenerativeAI } from "@google/generative-ai";
import { TaskType } from "@google/generative-ai";

const GENERATIVE_AI_MODEL = "gemini-embedding-001";
const OUTPUT_DIMENSIONALITY = 768;

if (!process.env.EMBEDDING_API_KEY) {
  throw new Error("Missing EMBEDDING_API_KEY environment variable");
}

const genAI = new GoogleGenerativeAI(process.env.EMBEDDING_API_KEY);
const model = genAI.getGenerativeModel({
  model: GENERATIVE_AI_MODEL,
});

export async function generateEmbedding(text: string): Promise<number[]> {
  if (!text || text.trim().length === 0) {
    throw new Error("Input text must not be empty or whitespace-only");
  }

  const result = await model.embedContent({
    content: { role: "user", parts: [{ text }] },
    taskType: TaskType.RETRIEVAL_DOCUMENT,
    outputDimensionality: OUTPUT_DIMENSIONALITY,
  } as any);

  const embedding = (result as { embedding: { values: number[] } }).embedding;

  if (!Array.isArray(embedding.values) || embedding.values.length !== OUTPUT_DIMENSIONALITY) {
    throw new Error(
      `Invalid embedding dimension: expected ${OUTPUT_DIMENSIONALITY}, got ${Array.isArray(embedding.values) ? embedding.values.length : "non-array"}`
    );
  }

  for (let i = 0; i < embedding.values.length; i++) {
    if (!Number.isFinite(embedding.values[i])) {
      throw new Error(
        `Embedding contains non-finite number at index ${i}`
      );
    }
  }

  return embedding.values;
}