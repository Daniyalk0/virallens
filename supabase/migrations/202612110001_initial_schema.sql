-- Required: pgvector is installed in the extensions schema.

-- 1. Documents
CREATE TABLE public.vl_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    current_version_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, user_id)
);

-- 2. Document versions
CREATE TABLE public.vl_document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL,
    user_id UUID NOT NULL,
    original_filename TEXT NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    file_size_bytes BIGINT NOT NULL,
    page_count INTEGER,
    status TEXT NOT NULL DEFAULT 'processing'
        CHECK (status IN ('processing', 'ready', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    UNIQUE (document_id, id),

    FOREIGN KEY (document_id, user_id)
        REFERENCES public.vl_documents(id, user_id)
        ON DELETE CASCADE
);

-- A document's active version must belong to that document.
ALTER TABLE public.vl_documents
ADD CONSTRAINT vl_documents_current_version_fk
FOREIGN KEY (id, current_version_id)
REFERENCES public.vl_document_versions(document_id, id);

-- 3. Extracted PDF chunks and embeddings
CREATE TABLE public.vl_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL,
    document_version_id UUID NOT NULL,
    chunk_index INTEGER NOT NULL,
    page_number INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding extensions.vector(768) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (document_id, document_version_id)
        REFERENCES public.vl_document_versions(document_id, id)
        ON DELETE CASCADE,

    UNIQUE (document_version_id, chunk_index)
);

-- 4. Conversations
CREATE TABLE public.vl_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'New conversation',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, user_id)
);

-- 5. Documents attached to conversations
CREATE TABLE public.vl_conversation_documents (
    conversation_id UUID NOT NULL,
    document_id UUID NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (conversation_id, document_id),

    FOREIGN KEY (conversation_id, user_id)
        REFERENCES public.vl_conversations(id, user_id)
        ON DELETE CASCADE,

    FOREIGN KEY (document_id, user_id)
        REFERENCES public.vl_documents(id, user_id)
        ON DELETE CASCADE
);

-- 6. Chat messages
CREATE TABLE public.vl_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL,
    user_id UUID NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    citations JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(citations) = 'array'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (conversation_id, user_id)
        REFERENCES public.vl_conversations(id, user_id)
        ON DELETE CASCADE
);

-- Indexes
CREATE INDEX vl_documents_user_idx
    ON public.vl_documents(user_id);

CREATE INDEX vl_versions_document_idx
    ON public.vl_document_versions(document_id);

CREATE INDEX vl_chunks_version_idx
    ON public.vl_chunks(document_version_id);

CREATE INDEX vl_chunks_embedding_idx
    ON public.vl_chunks
    USING hnsw (embedding extensions.vector_cosine_ops);

CREATE INDEX vl_conversations_user_idx
    ON public.vl_conversations(user_id);

CREATE INDEX vl_messages_conversation_idx
    ON public.vl_messages(conversation_id, created_at);

-- Backend-only access: enable RLS without client-facing policies.
-- The backend will use the service-role key and enforce ownership itself.
ALTER TABLE public.vl_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vl_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vl_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vl_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vl_conversation_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vl_messages ENABLE ROW LEVEL SECURITY;