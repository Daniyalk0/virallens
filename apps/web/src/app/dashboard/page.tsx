"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import DashboardNavbar from "@/components/dashboard/DashboardNavbar";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase/client";

type ApiDocument = {
  id: string;
  title: string;
  created_at: string;
  page_count: number | null;
  status: string | null;
  chunk_count: number;
};

function isApiDocument(value: unknown): value is ApiDocument {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "created_at" in value &&
    typeof value.created_at === "string" &&
    "page_count" in value &&
    (typeof value.page_count === "number" || value.page_count === null) &&
    "status" in value &&
    (typeof value.status === "string" || value.status === null) &&
    "chunk_count" in value &&
    typeof value.chunk_count === "number"
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

function formatUploadDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function statusStyles(status: string | null): string {
  switch (status) {
    case "ready":
      return "border-lime-300/20 bg-lime-300/10 text-lime-200";
    case "processing":
      return "border-amber-300/20 bg-amber-300/10 text-amber-200";
    case "failed":
      return "border-red-300/20 bg-red-300/10 text-red-200";
    default:
      return "border-white/10 bg-white/5 text-white/60";
  }
}

export default function DashboardPage() {
  const [documents, setDocuments] = useState<ApiDocument[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [documentsUserId, setDocumentsUserId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replacementTargetId, setReplacementTargetId] = useState<string | null>(
    null,
  );
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const replacementInputRef = useRef<HTMLInputElement | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const documentRequestIdRef = useRef(0);
  const notificationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  function clearNotificationTimeout() {
    if (notificationTimeoutRef.current !== null) {
      clearTimeout(notificationTimeoutRef.current);
      notificationTimeoutRef.current = null;
    }
  }

  function dismissNotifications() {
    clearNotificationTimeout();
    setActionError(null);
    setSuccessMessage(null);
  }

  function showActionError(message: string) {
    clearNotificationTimeout();
    setSuccessMessage(null);
    setActionError(message);
    notificationTimeoutRef.current = setTimeout(() => {
      setActionError(null);
      notificationTimeoutRef.current = null;
    }, 5000);
  }

  function showSuccessMessage(message: string) {
    clearNotificationTimeout();
    setActionError(null);
    setSuccessMessage(message);
    notificationTimeoutRef.current = setTimeout(() => {
      setSuccessMessage(null);
      notificationTimeoutRef.current = null;
    }, 3000);
  }

  useEffect(
    () => () => {
      if (notificationTimeoutRef.current !== null) {
        clearTimeout(notificationTimeoutRef.current);
      }
    },
    [],
  );

  const fetchDocuments = useCallback(async (): Promise<ApiDocument[]> => {
    const response = await apiFetch("/api/documents");
    const result: unknown = await response.json();

    if (!Array.isArray(result) || !result.every(isApiDocument)) {
      throw new Error("The document list response was not in the expected format.");
    }

    return result;
  }, []);

  const loadDocuments = useCallback(async (userId: string) => {
    const requestId = ++documentRequestIdRef.current;
    setIsLoading(true);

    try {
      const result = await fetchDocuments();
      if (
        requestId === documentRequestIdRef.current &&
        activeUserIdRef.current === userId
      ) {
        setDocuments(result);
        setDocumentsUserId(userId);
        setListError(null);
        return true;
      }
    } catch (error) {
      if (
        requestId === documentRequestIdRef.current &&
        activeUserIdRef.current === userId
      ) {
        setListError(getErrorMessage(error));
      }
    } finally {
      if (
        requestId === documentRequestIdRef.current &&
        activeUserIdRef.current === userId
      ) {
        setIsLoading(false);
      }
    }

    return false;
  }, [fetchDocuments]);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (nextUserId === activeUserIdRef.current) {
        return;
      }

      activeUserIdRef.current = nextUserId;
      documentRequestIdRef.current += 1;
      setActiveUserId(nextUserId);
      setDocuments([]);
      setDocumentsUserId(null);
      setListError(null);
      setIsLoading(true);
      if (nextUserId) {
        queueMicrotask(() => {
          if (activeUserIdRef.current === nextUserId) {
            void loadDocuments(nextUserId);
          }
        });
      }
    });

    return () => {
      documentRequestIdRef.current += 1;
      activeUserIdRef.current = null;
      subscription.unsubscribe();
    };
  }, [loadDocuments]);

  const isDocumentsLoading =
    isLoading ||
    activeUserId === null ||
    documentsUserId !== activeUserId;

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    dismissNotifications();

    if (file && !file.name.toLowerCase().endsWith(".pdf")) {
      setSelectedFile(null);
      showActionError("Please choose a PDF file.");
      event.target.value = "";
      return;
    }

    setSelectedFile(file);
  }

  async function handleUpload() {
    if (!selectedFile) {
      showActionError("Choose a PDF file to upload.");
      return;
    }

    setIsUploading(true);
    dismissNotifications();

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      await apiFetch("/api/documents", {
        method: "POST",
        body: formData,
      });

      setSelectedFile(null);
      const fileInput = document.getElementById(
        "document-file",
      ) as HTMLInputElement | null;
      if (fileInput) {
        fileInput.value = "";
      }

      const userId = activeUserIdRef.current;
      if (userId && await loadDocuments(userId)) {
        showSuccessMessage("Your document was uploaded successfully.");
      }
    } catch (error) {
      showActionError(getErrorMessage(error));
    } finally {
      setIsUploading(false);
    }
  }

  function openReplacePicker(document: ApiDocument) {
    setReplacementTargetId(document.id);
    dismissNotifications();

    if (replacementInputRef.current) {
      replacementInputRef.current.value = "";
      replacementInputRef.current.click();
    }
  }

  async function handleReplaceFileChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    const documentId = replacementTargetId;
    setReplacementTargetId(null);

    if (!file || !documentId) {
      return;
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      showActionError("Please choose a PDF file to replace this document.");
      input.value = "";
      return;
    }

    setReplacingId(documentId);
    dismissNotifications();

    try {
      const formData = new FormData();
      formData.append("file", file);
      await apiFetch(
        `/api/documents/${encodeURIComponent(documentId)}/versions`,
        {
          method: "POST",
          body: formData,
        },
      );

      const userId = activeUserIdRef.current;
      if (userId && await loadDocuments(userId)) {
        showSuccessMessage("Document replaced successfully.");
      }
    } catch (error) {
      showActionError(getErrorMessage(error));
    } finally {
      setReplacingId(null);
      input.value = "";
    }
  }

  async function handleDelete(document: ApiDocument) {
    const confirmed = window.confirm(
      `Delete "${document.title}"? This action cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }

    setDeletingId(document.id);
    dismissNotifications();

    try {
      await apiFetch(`/api/documents/${encodeURIComponent(document.id)}`, {
        method: "DELETE",
      });

      const userId = activeUserIdRef.current;
      if (userId && await loadDocuments(userId)) {
        showSuccessMessage("Document deleted.");
      }
    } catch (error) {
      showActionError(getErrorMessage(error));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <ProtectedRoute>
      <main className="min-h-screen bg-[#11130f] text-[#f4f5ef]">
        <DashboardNavbar />

        <input
          ref={replacementInputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => void handleReplaceFileChange(event)}
          className="hidden"
          aria-label="Choose replacement PDF"
        />

        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
          <div className="mb-9">
            <p className="text-sm font-medium text-lime-300">Your workspace</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Your documents
            </h1>
            <p className="mt-3 text-sm text-white/50">
              Upload PDFs and explore what&apos;s inside.
            </p>
          </div>

          <section className="mb-9 rounded-2xl border border-white/10 bg-[#181a16] p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Upload a document
            </h2>
            <p className="mt-1 text-sm text-white/45">
              Choose a PDF to add it to your workspace.
            </p>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                id="document-file"
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleFileChange}
                disabled={isUploading}
                className="block min-w-0 flex-1 text-sm text-white/55 file:mr-4 file:rounded-lg file:border-0 file:bg-white/8 file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-white/80 hover:file:bg-white/12 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={handleUpload}
                disabled={!selectedFile || isUploading}
                className="h-11 shrink-0 rounded-lg bg-lime-300 px-5 text-sm font-semibold text-[#171a12] transition hover:bg-lime-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isUploading ? "Uploading..." : "Upload PDF"}
              </button>
            </div>

            {selectedFile && (
              <p className="mt-3 truncate text-xs text-white/45">
                Selected: {selectedFile.name}
              </p>
            )}
          </section>

          {actionError && (
            <p
              role="alert"
              className="mb-5 rounded-xl border border-red-300/20 bg-red-300/5 px-4 py-3 text-sm text-red-200"
            >
              {actionError}
            </p>
          )}
          {successMessage && (
            <p
              role="status"
              className="mb-5 rounded-xl border border-lime-300/20 bg-lime-300/5 px-4 py-3 text-sm text-lime-200"
            >
              {successMessage}
            </p>
          )}

          <section aria-busy={isDocumentsLoading}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Documents</h2>
              {!isDocumentsLoading && !listError && (
                <span className="text-xs text-white/40">
                  {documents.length} {documents.length === 1 ? "file" : "files"}
                </span>
              )}
            </div>

            {isDocumentsLoading ? (
              <div
                role="status"
                className="flex items-center justify-center rounded-2xl border border-white/8 bg-white/[0.02] px-6 py-14 text-sm text-white/50"
              >
                <span
                  aria-hidden="true"
                  className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-lime-300"
                />
                Loading your documents...
              </div>
            ) : listError ? (
              <div className="rounded-2xl border border-red-300/15 bg-red-300/[0.03] px-6 py-10 text-center">
                <p role="alert" className="text-sm text-red-200">
                  {listError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                  if (activeUserId) {
                    void loadDocuments(activeUserId);
                  }
                  }}
                  className="mt-4 rounded-lg border border-white/15 px-4 py-2 text-sm text-white/75 transition hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
                >
                  Try again
                </button>
              </div>
            ) : documents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-14 text-center">
                <h3 className="text-sm font-medium text-white/80">
                  No documents yet
                </h3>
                <p className="mt-2 text-sm text-white/45">
                  Upload your first PDF to get started.
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {documents.map((document) => (
                  <li
                    key={document.id}
                    className="flex flex-col gap-4 rounded-2xl border border-white/8 bg-[#181a16] p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="max-w-full truncate text-sm font-semibold text-white sm:max-w-md">
                          {document.title}
                        </h3>
                        <span
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize ${statusStyles(document.status)}`}
                        >
                          {document.status ?? "unknown"}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/40">
                        <span>
                          {document.page_count ?? "—"}{" "}
                          {document.page_count === 1 ? "page" : "pages"}
                        </span>
                        <span>
                          {document.chunk_count}{" "}
                          {document.chunk_count === 1 ? "chunk" : "chunks"}
                        </span>
                        <time dateTime={document.created_at}>
                          Uploaded {formatUploadDate(document.created_at)}
                        </time>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-center">
                      <button
                        type="button"
                        onClick={() => openReplacePicker(document)}
                        disabled={replacingId !== null}
                        className="rounded-lg border border-lime-300/20 px-3.5 py-2 text-xs font-medium text-lime-200 transition hover:border-lime-300/35 hover:bg-lime-300/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {replacingId === document.id
                          ? "Replacing..."
                          : "Replace PDF"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(document)}
                        disabled={deletingId === document.id || isUploading}
                        className="rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-white/55 transition hover:border-red-300/25 hover:bg-red-300/5 hover:text-red-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingId === document.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </ProtectedRoute>
  );
}
