# ViralLens

Chat with your PDFs and get AI-generated answers grounded in document content, with page-level citations.

## Features

- Email/password authentication
- Upload, view, and delete PDF documents
- Replace documents with version tracking
- Ask questions across selected documents
- AI-generated answers with document and page citations
- User-specific document and conversation access
- Answers questions only from retrieved document context

## Tech Stack

**Frontend:** Next.js, React, TypeScript, Tailwind CSS  
**Backend:** Node.js, Express, TypeScript  
**Database:** Supabase PostgreSQL, pgvector  
**Authentication & Storage:** Supabase Auth, Supabase Storage  
**PDF Processing:** pdfjs-dist  
**AI:** Gemini Embeddings, Groq LLM

## Local Setup

### Prerequisites

- Node.js
- pnpm
- Supabase project with pgvector enabled
- Gemini API key
- Groq API key

### Installation

```bash
pnpm install
```

Create environment files using the examples:

- `apps/api/.env.example` → `apps/api/.env`
- `apps/web/.env.local` (configure the required frontend variables)

Configure your Supabase credentials, database connection, and AI API keys.

Run the database migration in:

`supabase/migrations/202612110001_initial_schema.sql`

Ensure the private Supabase Storage bucket `virallens-documents` exists.

### Run the application

Start the backend:

```bash
pnpm dev:api
```

Start the frontend in another terminal:

```bash
pnpm dev:web
```

Frontend: `http://localhost:3000`  
Backend: `http://localhost:4000`

## Architecture

The frontend communicates with an Express API using Supabase access tokens. The backend verifies authentication, processes uploaded PDFs, extracts page-level text, generates embeddings, and stores chunks in PostgreSQL with pgvector.

For questions, the backend retrieves relevant chunks from the selected documents' current versions and sends them to the LLM. Citations are mapped back to actual document chunks and page numbers.

Document replacements are processed as new versions. The current version changes only after successful processing, preventing incomplete replacements from affecting retrieval.

## Limitations

- Scanned/image-only PDFs are not supported (OCR is not implemented).
- Complex PDF tables may not preserve their original layout perfectly.
- Retrieval quality depends on PDF extraction, chunking, embeddings, and similarity thresholds.

## AI Usage

See [`docs/AI_USAGE.md`](docs/AI_USAGE.md) for AI tools, instructions, prompts, and examples of AI-generated mistakes identified during development.