# AI Usage Documentation

## Tools Used

- **GitHub Copilot:** Code generation, implementation, debugging, and frontend development.
- **ChatGPT:** Architecture planning, technical decisions, implementation guidance, and reviewing AI-generated changes.

## AI Instructions

Project-specific instructions are maintained in:

- `.github/copilot-instructions.md`

These instructions cover the architecture, technology stack, security requirements, RAG behaviour, document versioning, and coding conventions.

## How AI Was Used

AI assistance was used for:

- PDF text extraction and page-aware chunking.
- Gemini embedding integration and Groq LLM integration.
- Authentication middleware and protected API routes.
- Document upload, replacement, deletion, and version management.
- Vector similarity retrieval and grounded answer generation.
- Frontend authentication, document management, and chat UI.
- Markdown rendering, citations, and navigation.

AI-generated code was reviewed, built, and manually tested before acceptance. Security, user isolation, document versioning, and citation correctness received particular attention.

## Representative Prompts and Instructions

Examples of implementation instructions used during development:

- Implement page-by-page PDF text extraction with page numbers, handling invalid and empty PDFs.
- Build a chunking service that preserves page references and uses overlapping chunks.
- Implement document replacement as a new version, activating it only after successful processing.
- Implement retrieval using pgvector, restricting results to the authenticated user's selected documents and their current versions.
- Build a chat interface that displays conversation history, answers, and document/page citations.
- Add a shared authenticated navbar and redirect users from the root route based on their Supabase session.

## AI Mistakes and Human Review

### 1. Citation ID mapping

During chat implementation, an AI-generated change initially used the temporary source label (`S1`) as the database chunk ID.

**How it was caught:** Manual API response inspection showed that the citation's `chunkId` was not a real database UUID.

**Correction:** Kept the actual chunk UUID separately from the temporary LLM citation label and mapped citations back to the original chunk record.

### 2. Raw Markdown and citation markers

The initial chat UI displayed Markdown formatting and internal citation markers as raw text.

**How it was caught:** Manual testing of generated answers in the browser.

**Correction:** Added safe Markdown rendering for common formatting and removed internal citation markers from displayed answer text. Visible citation details are rendered from the validated citation data.

### 3. Authentication redirect race

An initial authentication guard change did not resolve a login issue where users were briefly redirected to the dashboard and then back to login.

**How it was caught:** Repeated manual login testing and browser console diagnostics.

**Outcome:** A further auth-state adjustment was attempted, but the issue remained locally. It was documented as requiring verification in the deployed environment rather than claiming it was resolved.

## Verification

Validation included:

- API and frontend TypeScript checks.
- ESLint checks.
- Production builds for both applications.
- Manual authentication and logout testing.
- Document upload, replacement, and deletion testing.
- Verification that failed replacements do not replace the active version.
- RAG answer, citation, and insufficient-context testing.
- User document-list isolation testing.