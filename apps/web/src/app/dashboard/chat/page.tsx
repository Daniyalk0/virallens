"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import DashboardNavbar from "@/components/dashboard/DashboardNavbar";
import { apiFetch } from "@/lib/api";

type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

type ApiDocument = {
  id: string;
  title: string;
  status: string | null;
};

type Citation = {
  documentName: string;
  pageNumber: number;
};

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  created_at: string;
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function isConversation(value: unknown): value is Conversation {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "created_at" in value &&
    typeof value.created_at === "string" &&
    "updated_at" in value &&
    typeof value.updated_at === "string"
  );
}

function isApiDocument(value: unknown): value is ApiDocument {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "status" in value &&
    (typeof value.status === "string" || value.status === null)
  );
}

function isCitation(value: unknown): value is Citation {
  return (
    typeof value === "object" &&
    value !== null &&
    "documentName" in value &&
    typeof value.documentName === "string" &&
    "pageNumber" in value &&
    typeof value.pageNumber === "number"
  );
}

function isMessage(value: unknown): value is Message {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "role" in value &&
    (value.role === "user" || value.role === "assistant") &&
    "content" in value &&
    typeof value.content === "string" &&
    "citations" in value &&
    Array.isArray(value.citations) &&
    value.citations.every(isCitation) &&
    "created_at" in value &&
    typeof value.created_at === "string"
  );
}

function isAnswerResponse(
  value: unknown,
): value is { question: string; answer: string; citations: Citation[] } {
  return (
    typeof value === "object" &&
    value !== null &&
    "question" in value &&
    typeof value.question === "string" &&
    "answer" in value &&
    typeof value.answer === "string" &&
    "citations" in value &&
    Array.isArray(value.citations) &&
    value.citations.every(isCitation)
  );
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const markdownToken = /(\*\*.+?\*\*|__.+?__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;

  return text
    .split(markdownToken)
    .filter(Boolean)
    .map((part, index) => {
      if (
        (part.startsWith("**") && part.endsWith("**")) ||
        (part.startsWith("__") && part.endsWith("__"))
      ) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }

      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={index}
            className="rounded bg-black/20 px-1 py-0.5 font-mono text-[0.9em]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }

      if (
        (part.startsWith("*") && part.endsWith("*")) ||
        (part.startsWith("_") && part.endsWith("_"))
      ) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }

      return part;
    });
}

function renderMarkdown(content: string): ReactNode {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    if (!lines[index].trim()) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(lines[index]);
    if (heading) {
      blocks.push(
        <h3 key={`heading-${index}`} className="text-base font-semibold text-white">
          {renderInlineMarkdown(heading[2])}
        </h3>,
      );
      index += 1;
      continue;
    }

    const firstListItem = /^\s*([-*+])\s+(.+)$/.exec(lines[index]);
    const firstOrderedItem = /^\s*\d+[.)]\s+(.+)$/.exec(lines[index]);
    if (firstListItem || firstOrderedItem) {
      const isOrdered = Boolean(firstOrderedItem);
      const items: string[] = [];

      while (index < lines.length) {
        const item = isOrdered
          ? /^\s*\d+[.)]\s+(.+)$/.exec(lines[index])
          : /^\s*([-*+])\s+(.+)$/.exec(lines[index]);
        if (!item) {
          break;
        }
        items.push(isOrdered ? item[1] : item[2]);
        index += 1;
      }

      const List = isOrdered ? "ol" : "ul";
      blocks.push(
        <List
          key={`list-${index}`}
          className={`space-y-1.5 pl-5 ${
            isOrdered ? "list-decimal" : "list-disc"
          }`}
        >
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInlineMarkdown(item)}</li>
          ))}
        </List>,
      );
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,6})\s+/.test(lines[index]) &&
      !/^\s*([-*+])\s+/.test(lines[index]) &&
      !/^\s*\d+[.)]\s+/.test(lines[index])
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(
      <p key={`paragraph-${index}`} className="leading-6">
        {renderInlineMarkdown(paragraph.join(" "))}
      </p>,
    );
  }

  return <div className="space-y-3">{blocks}</div>;
}

function removeCitationMarkers(content: string): string {
  return content
    .replace(/\s*(?:\[S\d+\]|【S\d+】)/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .trim();
}

async function fetchConversations(): Promise<Conversation[]> {
  const response = await apiFetch("/api/conversations");
  const result: unknown = await response.json();

  if (
    typeof result !== "object" ||
    result === null ||
    !("conversations" in result) ||
    !Array.isArray(result.conversations) ||
    !result.conversations.every(isConversation)
  ) {
    throw new Error("The conversation list response was not in the expected format.");
  }

  return result.conversations;
}

async function fetchDocuments(): Promise<ApiDocument[]> {
  const response = await apiFetch("/api/documents");
  const result: unknown = await response.json();

  if (!Array.isArray(result) || !result.every(isApiDocument)) {
    throw new Error("The document list response was not in the expected format.");
  }

  return result;
}

export default function ChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [documents, setDocuments] = useState<ApiDocument[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [messagesReloadKey, setMessagesReloadKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const sendErrorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function dismissSendError() {
    if (sendErrorTimeoutRef.current !== null) {
      clearTimeout(sendErrorTimeoutRef.current);
      sendErrorTimeoutRef.current = null;
    }
    setSendError(null);
  }

  function showSendError(message: string) {
    dismissSendError();
    setSendError(message);
    sendErrorTimeoutRef.current = setTimeout(() => {
      setSendError(null);
      sendErrorTimeoutRef.current = null;
    }, 5000);
  }

  useEffect(
    () => () => {
      if (sendErrorTimeoutRef.current !== null) {
        clearTimeout(sendErrorTimeoutRef.current);
      }
    },
    [],
  );

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const [nextConversations, nextDocuments] = await Promise.all([
        fetchConversations(),
        fetchDocuments(),
      ]);
      setConversations(nextConversations);
      setDocuments(nextDocuments);
      setSelectedConversationId(
        (currentId) =>
          currentId && nextConversations.some(({ id }) => id === currentId)
            ? currentId
            : (nextConversations[0]?.id ?? null),
      );
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await fetchConversations());
      setListError(null);
    } catch (error) {
      setListError(getErrorMessage(error));
    }
  }, []);

  useEffect(() => {
    let isCurrent = true;
    Promise.resolve().then(() => {
      if (isCurrent) {
        void loadWorkspace();
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [loadWorkspace]);

  useEffect(() => {
    if (!selectedConversationId) {
      return;
    }

    let isCurrent = true;

    Promise.resolve()
      .then(() => {
        if (isCurrent) {
          setMessages([]);
          setIsMessagesLoading(true);
          setMessagesError(null);
        }
        return apiFetch(
          `/api/conversations/${encodeURIComponent(selectedConversationId)}/messages`,
        );
      })
      .then((response) => response.json())
      .then((result: unknown) => {
        if (
          typeof result !== "object" ||
          result === null ||
          !("messages" in result) ||
          !Array.isArray(result.messages) ||
          !result.messages.every(isMessage)
        ) {
          throw new Error("The message list response was not in the expected format.");
        }

        if (isCurrent) {
          setMessages(result.messages);
        }
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setMessagesError(getErrorMessage(error));
        }
      })
      .finally(() => {
        if (isCurrent) {
          setIsMessagesLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [messagesReloadKey, selectedConversationId]);

  function toggleDocument(documentId: string) {
    setSelectedDocumentIds((currentIds) =>
      currentIds.includes(documentId)
        ? currentIds.filter((id) => id !== documentId)
        : [...currentIds, documentId],
    );
  }

  async function handleCreateConversation() {
    if (selectedDocumentIds.length === 0) {
      return;
    }

    setIsCreating(true);
    setListError(null);

    try {
      const response = await apiFetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentIds: selectedDocumentIds }),
      });
      const result: unknown = await response.json();

      if (
        typeof result !== "object" ||
        result === null ||
        !("id" in result) ||
        typeof result.id !== "string"
      ) {
        throw new Error("The new conversation response was not in the expected format.");
      }

      setSelectedDocumentIds([]);
      setSelectedConversationId(result.id);
      await refreshConversations();
    } catch (error) {
      setListError(getErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  }

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedQuestion = question.trim();

    if (!selectedConversationId || !trimmedQuestion || isSending) {
      return;
    }

    setIsSending(true);
    dismissSendError();

    try {
      const response = await apiFetch(
        `/api/conversations/${encodeURIComponent(selectedConversationId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: trimmedQuestion }),
        },
      );
      const result: unknown = await response.json();

      if (!isAnswerResponse(result)) {
        throw new Error("The answer response was not in the expected format.");
      }

      const timestamp = new Date().toISOString();
      const localKey = `local-${Date.now()}`;
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `${localKey}-user`,
          role: "user",
          content: result.question,
          citations: [],
          created_at: timestamp,
        },
        {
          id: `${localKey}-assistant`,
          role: "assistant",
          content: result.answer,
          citations: result.citations,
          created_at: timestamp,
        },
      ]);
      setQuestion("");
      await refreshConversations();
    } catch (error) {
      showSendError(getErrorMessage(error));
    } finally {
      setIsSending(false);
    }
  }

  const selectedConversation = conversations.find(
    ({ id }) => id === selectedConversationId,
  );
  const readyDocuments = documents.filter(
    (document) => document.status === "ready",
  );

  return (
    <ProtectedRoute>
      <main className="min-h-screen bg-[#11130f] text-[#f4f5ef]">
        <DashboardNavbar />

        <div className="mx-auto grid min-h-[calc(100vh-74px)] max-w-[1440px] grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="border-b border-white/8 p-4 sm:p-6 lg:border-r lg:border-b-0">
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">
                Workspace
              </p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight">
                Document chat
              </h1>
              <p className="mt-2 text-sm leading-6 text-white/45">
                Ask questions and get answers grounded in your PDFs.
              </p>
            </div>

            <section className="rounded-2xl border border-white/10 bg-[#181a16] p-4">
              <h2 className="text-sm font-semibold">Start a conversation</h2>
              <p className="mt-1 text-xs leading-5 text-white/45">
                Choose one or more ready documents.
              </p>

              {isLoading ? (
                <p className="mt-4 text-xs text-white/45">Loading documents...</p>
              ) : loadError ? (
                <p className="mt-4 text-xs text-red-200">
                  Documents are unavailable until the workspace loads.
                </p>
              ) : documents.length === 0 ? (
                <p className="mt-4 text-xs leading-5 text-white/45">
                  Upload a PDF before starting a chat.
                </p>
              ) : (
                <ul className="mt-4 max-h-48 space-y-2 overflow-y-auto">
                  {documents.map((document) => {
                    const isReady = document.status === "ready";

                    return (
                      <li key={document.id}>
                        <label
                          className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
                            isReady
                              ? "cursor-pointer border-white/8 hover:border-white/15"
                              : "cursor-not-allowed border-white/5 opacity-45"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedDocumentIds.includes(document.id)}
                            onChange={() => toggleDocument(document.id)}
                            disabled={!isReady || isCreating}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-lime-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-medium text-white/80">
                              {document.title}
                            </span>
                            {!isReady && (
                              <span className="mt-1 block text-[11px] capitalize text-white/40">
                                {document.status ?? "Unavailable"}
                              </span>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}

              {documents.length > 0 && readyDocuments.length === 0 && !isLoading && (
                <p className="mt-3 text-xs leading-5 text-amber-200/80">
                  Your documents need to finish processing before they can be used.
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleCreateConversation()}
                disabled={
                  selectedDocumentIds.length === 0 ||
                  isCreating ||
                  isLoading ||
                  isSending
                }
                className="mt-4 flex h-10 w-full items-center justify-center rounded-lg bg-lime-300 px-4 text-sm font-semibold text-[#171a12] transition hover:bg-lime-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-200 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isCreating ? "Creating..." : "New conversation"}
              </button>
            </section>

            {listError && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-red-300/20 bg-red-300/5 px-3 py-2.5 text-xs text-red-200"
              >
                {listError}
              </p>
            )}

            <section className="mt-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/40">
                  Recent chats
                </h2>
                {!isLoading && (
                  <span className="text-xs text-white/35">
                    {conversations.length}
                  </span>
                )}
              </div>

              {isLoading ? (
                <p role="status" className="py-3 text-sm text-white/45">
                  Loading conversations...
                </p>
              ) : loadError ? (
                <div className="rounded-xl border border-red-300/15 bg-red-300/[0.03] p-3">
                  <p role="alert" className="text-xs text-red-200">
                    {loadError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadWorkspace()}
                    className="mt-2 text-xs font-medium text-white/75 underline decoration-white/25 underline-offset-4 hover:text-white"
                  >
                    Try again
                  </button>
                </div>
              ) : conversations.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-xs leading-5 text-white/40">
                  No conversations yet. Choose documents above to get started.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {conversations.map((conversation) => (
                    <li key={conversation.id}>
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => {
                          setSelectedConversationId(conversation.id);
                          setMessagesError(null);
                        }}
                        aria-current={
                          selectedConversationId === conversation.id
                            ? "page"
                            : undefined
                        }
                        className={`w-full rounded-xl px-3.5 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300 ${
                          selectedConversationId === conversation.id
                            ? "border border-lime-300/20 bg-lime-300/[0.08] text-lime-100"
                            : "border border-transparent text-white/65 hover:bg-white/[0.04] hover:text-white"
                        }`}
                      >
                        <span className="block truncate text-sm font-medium">
                          {conversation.title}
                        </span>
                        <time
                          dateTime={conversation.updated_at}
                          className="mt-1 block text-[11px] text-white/35"
                        >
                          {new Intl.DateTimeFormat(undefined, {
                            month: "short",
                            day: "numeric",
                          }).format(new Date(conversation.updated_at))}
                        </time>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>

          <section className="flex min-h-[65vh] flex-col lg:min-h-0">
            <div className="border-b border-white/8 px-5 py-4 sm:px-8">
              <h2 className="truncate text-sm font-semibold text-white/90">
                {selectedConversation?.title ?? "Your conversation"}
              </h2>
              <p className="mt-1 text-xs text-white/40">
                Answers are based on the documents attached to this chat.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
              {loadError ? (
                <div className="mx-auto max-w-lg rounded-2xl border border-red-300/15 bg-red-300/[0.03] p-6 text-center">
                  <p className="text-sm text-red-200">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadWorkspace()}
                    className="mt-4 rounded-lg border border-white/15 px-4 py-2 text-sm text-white/75 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
                  >
                    Try again
                  </button>
                </div>
              ) : isMessagesLoading ? (
                <div
                  role="status"
                  className="flex items-center justify-center py-16 text-sm text-white/45"
                >
                  <span
                    aria-hidden="true"
                    className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-lime-300"
                  />
                  Loading messages...
                </div>
              ) : messagesError ? (
                <div className="mx-auto max-w-lg rounded-2xl border border-red-300/15 bg-red-300/[0.03] p-6 text-center">
                  <p role="alert" className="text-sm text-red-200">
                    {messagesError}
                  </p>
                  {selectedConversationId && (
                    <button
                      type="button"
                      onClick={() => {
                        setMessagesReloadKey((key) => key + 1);
                      }}
                      className="mt-4 rounded-lg border border-white/15 px-4 py-2 text-sm text-white/75 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
                    >
                      Try again
                    </button>
                  )}
                </div>
              ) : !selectedConversationId ? (
                <div className="flex h-full min-h-64 flex-col items-center justify-center text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-lime-300/15 bg-lime-300/[0.06] text-lime-300">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      className="h-6 w-6"
                    >
                      <path
                        d="M7 8h10M7 12h6m-8 8 2.8-3H18a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v11a3 3 0 0 0 2 2.83V20Z"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-white/85">
                    Start with your documents
                  </h3>
                  <p className="mt-2 max-w-sm text-sm leading-6 text-white/45">
                    Select one or more ready documents to create a conversation.
                  </p>
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full min-h-64 flex-col items-center justify-center text-center">
                  <h3 className="text-sm font-semibold text-white/80">
                    Ask your first question
                  </h3>
                  <p className="mt-2 max-w-sm text-sm leading-6 text-white/45">
                    Answers will include citations to the documents and pages
                    they come from.
                  </p>
                </div>
              ) : (
                <div className="mx-auto flex max-w-3xl flex-col gap-6">
                  {messages.map((message) => (
                    <article
                      key={message.id}
                      className={`flex gap-3 ${
                        message.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`min-w-0 max-w-[88%] rounded-2xl px-4 py-3.5 sm:max-w-[80%] ${
                          message.role === "user"
                            ? "bg-lime-300 text-[#171a12]"
                            : "border border-white/8 bg-[#181a16] text-white/85"
                        }`}
                      >
                        <p
                          className={`mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                            message.role === "user"
                              ? "text-[#171a12]/55"
                              : "text-lime-300/80"
                          }`}
                        >
                          {message.role === "user" ? "You" : "Assistant"}
                        </p>
                        <div className="break-words text-sm">
                          {message.role === "assistant" ? (
                            renderMarkdown(removeCitationMarkers(message.content))
                          ) : (
                            <p className="whitespace-pre-wrap leading-6">
                              {message.content}
                            </p>
                          )}
                        </div>
                        {message.role === "assistant" &&
                          message.citations.length > 0 && (
                            <div className="mt-4 border-t border-white/8 pt-3">
                              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">
                                Sources
                              </p>
                              <ul className="flex flex-wrap gap-2">
                                {message.citations.map((citation, index) => (
                                  <li
                                    key={`${citation.documentName}-${citation.pageNumber}-${index}`}
                                    className="max-w-full rounded-lg border border-lime-300/15 bg-lime-300/[0.05] px-2.5 py-1.5 text-xs text-lime-100/85"
                                  >
                                    <span className="break-all">
                                      {citation.documentName}
                                    </span>
                                    <span className="ml-1.5 text-lime-200/55">
                                      · Page {citation.pageNumber}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                      </div>
                    </article>
                  ))}
                  {isSending && (
                    <div role="status" className="flex items-center gap-3 text-sm text-white/45">
                      <span
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-lime-300"
                      />
                      Finding an answer...
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-white/8 bg-[#11130f] px-4 py-4 sm:px-8 sm:py-5">
              {sendError && (
                <p
                  role="alert"
                  className="mx-auto mb-3 max-w-3xl rounded-xl border border-red-300/20 bg-red-300/5 px-4 py-2.5 text-sm text-red-200"
                >
                  {sendError}
                </p>
              )}
              <form
                onSubmit={handleSendMessage}
                className="mx-auto flex max-w-3xl items-end gap-3 rounded-2xl border border-white/10 bg-[#181a16] p-2.5 focus-within:border-lime-300/30"
              >
                <label htmlFor="chat-question" className="sr-only">
                  Ask a question about your documents
                </label>
                <textarea
                  id="chat-question"
                  rows={2}
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder={
                    selectedConversationId
                      ? "Ask a question about your documents..."
                      : "Start a conversation to ask a question..."
                  }
                  disabled={!selectedConversationId || isSending}
                  maxLength={5000}
                  className="max-h-40 min-h-12 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-sm leading-6 text-white outline-none placeholder:text-white/30 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={
                    !selectedConversationId || !question.trim() || isSending
                  }
                  aria-label="Send question"
                  className="flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-lime-300 px-4 text-sm font-semibold text-[#171a12] transition hover:bg-lime-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-200 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="hidden sm:inline">
                    {isSending ? "Sending..." : "Send"}
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="h-4 w-4"
                  >
                    <path
                      d="m5 12 14-7-4.5 14-2.5-6.5L5 12Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="m12 12 7-7"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </form>
              <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-white/30">
                ViralLens answers using the documents selected for this chat.
              </p>
            </div>
          </section>
        </div>
      </main>
    </ProtectedRoute>
  );
}
