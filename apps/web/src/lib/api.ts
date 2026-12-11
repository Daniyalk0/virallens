import { supabase } from "@/lib/supabase/client";

function getApiErrorMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("error" in body)) {
    return undefined;
  }

  const { error } = body;
  if (typeof error === "string" && error.trim()) {
    return error;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return undefined;
}

export async function apiFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw new Error(`Unable to verify your session: ${sessionError.message}`);
  }

  if (!session) {
    throw new Error("No active session. Please sign in to continue.");
  }

  const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!apiBaseUrl) {
    throw new Error("NEXT_PUBLIC_API_URL is not configured.");
  }

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${session.access_token}`);

  const baseUrl = apiBaseUrl.endsWith("/") ? apiBaseUrl : `${apiBaseUrl}/`;
  const requestPath = path.startsWith("/") ? path.slice(1) : path;
  const response = await fetch(`${baseUrl}${requestPath}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errorBody: unknown = await response
      .clone()
      .json()
      .catch(() => undefined);
    const message =
      getApiErrorMessage(errorBody) ??
      `Request failed with status ${response.status}.`;

    throw new Error(message);
  }

  return response;
}
