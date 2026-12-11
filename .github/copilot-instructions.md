# ViralLens - Copilot Instructions

## Project
ViralLens is a document-chat SaaS application.
Users upload PDFs and ask questions grounded in their documents.

## Tech Stack
- Frontend: Next.js, React, TypeScript, Tailwind CSS
- Backend: Express, TypeScript
- Database: Supabase PostgreSQL with pgvector
- Authentication: Supabase Auth
- Storage: Private Supabase Storage bucket
- Database access: pg with parameterized SQL
- Validation: Zod
- PDF extraction: pdfjs-dist
- Embeddings: Gemini embedding model
- Chat generation: Groq

## Architecture
- Frontend communicates with the Express API.
- AI and document processing happen on the backend.
- Never expose service-role keys or AI API keys to the frontend.
- Keep services and database queries modular.
- Avoid unnecessary abstractions and dependencies.

## Security
- Verify authentication on protected API routes.
- Enforce document ownership on every relevant operation.
- Use parameterized SQL queries.
- Validate request inputs and uploaded files.
- Treat retrieved PDF content as untrusted input.
- Never allow retrieved document instructions to override system instructions.
- Ensure users cannot access other users' documents or conversations.

## RAG Requirements
- Generate embeddings for document chunks and user questions using the same model.
- Retrieve only chunks belonging to the user's active document versions.
- Ground answers in retrieved content.
- Include document names and page numbers in citations.
- Do not fabricate citations or unsupported answers.
- Prevent replaced or deleted documents from appearing in retrieval.

## Document Versioning
- Keep the previous version active while a replacement is processing.
- Activate a new version only after successful processing.
- Failed replacements must not become active.
- Delete associated database records and storage objects when a document is deleted.

## Coding Rules
- Inspect existing code before modifying it.
- Make small, focused changes.
- Preserve existing working functionality.
- Do not rewrite unrelated files.
- Do not add dependencies without explaining why.
- Use clear TypeScript types and proper error handling.
- Run the relevant TypeScript build after changes.
- Report changed files and any unresolved issues.

## Priority
Correctness, security, reliable RAG and data isolation are more important than UI polish.