"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type AuthMode = "login" | "signup";
type Notice = { type: "error" | "success"; text: string };

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function dismissNotice() {
    if (noticeTimeoutRef.current !== null) {
      clearTimeout(noticeTimeoutRef.current);
      noticeTimeoutRef.current = null;
    }
    setNotice(null);
  }

  function showNotice(nextNotice: Notice) {
    dismissNotice();
    setNotice(nextNotice);
    noticeTimeoutRef.current = setTimeout(
      () => {
        setNotice(null);
        noticeTimeoutRef.current = null;
      },
      nextNotice.type === "success" ? 3000 : 5000,
    );
  }

  useEffect(
    () => () => {
      if (noticeTimeoutRef.current !== null) {
        clearTimeout(noticeTimeoutRef.current);
      }
    },
    [],
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    dismissNotice();

    try {
      const { data, error } =
        mode === "login"
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({ email, password });

      if (error) {
        showNotice({ type: "error", text: error.message });
        return;
      }

      if (mode === "signup" && !data.session) {
        showNotice({
          type: "success",
          text: "Account created. Check your email for a confirmation link to finish signing up.",
        });
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      showNotice({
        type: "error",
        text: "Something went wrong. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    if (mode !== nextMode) {
      setEmail("");
      setPassword("");
    }
    setMode(nextMode);
    dismissNotice();
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#11130f] px-4 py-10 text-[#f4f5ef] sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-40 -top-40 h-96 w-96 rounded-full bg-lime-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 -right-32 h-96 w-96 rounded-full bg-lime-300/5 blur-3xl"
      />

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-[#181a16] shadow-2xl shadow-black/30 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden flex-col justify-between border-r border-white/8 bg-gradient-to-br from-[#20241c] via-[#191c17] to-[#151713] p-12 lg:flex">
          <Link
            href="/"
            className="flex w-fit items-center gap-3"
            aria-label="ViralLens home"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-300 text-[#171a12]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="h-6 w-6"
              >
                <path
                  d="M4 17.5 9 12l3.5 3.5L20 7"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M14.5 7H20v5.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight">ViralLens</span>
          </Link>

          <div className="my-16 max-w-md">
            <p className="mb-5 text-xs font-semibold uppercase tracking-[0.2em] text-lime-300">
              Your documents, understood
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight text-white">
              Find the signal in every page.
            </h1>
            <p className="mt-5 text-base leading-7 text-white/55">
              Bring your documents together and get clear, grounded answers in
              seconds.
            </p>

            <div className="mt-10 rounded-2xl border border-white/10 bg-black/15 p-5">
              <div className="mb-4 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-lime-300" />
                <span className="text-xs font-medium text-white/50">
                  A better way to read
                </span>
              </div>
              <p className="text-sm leading-6 text-white/75">
                Ask a question. Get an answer grounded in the content you
                uploaded, with sources you can follow up on.
              </p>
            </div>
          </div>

          <p className="text-xs text-white/35">
            A clearer view of what you already know.
          </p>
        </section>

        <section className="flex flex-col justify-center px-6 py-10 sm:px-12 sm:py-14">
          <Link href="/" className="mb-10 flex w-fit items-center gap-3 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300 text-[#171a12]">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="h-5 w-5"
              >
                <path
                  d="M4 17.5 9 12l3.5 3.5L20 7"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M14.5 7H20v5.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="text-lg font-semibold tracking-tight">ViralLens</span>
          </Link>

          <div className="mb-8">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-white/50">
              {mode === "login"
                ? "Sign in to pick up where you left off."
                : "Get started with your documents today."}
            </p>
          </div>

          <div className="mb-7 grid grid-cols-2 rounded-xl border border-white/8 bg-black/20 p-1">
            {(["login", "signup"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => changeMode(option)}
                aria-pressed={mode === option}
                className={`rounded-lg px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300 ${
                  mode === option
                    ? "bg-[#30352a] text-lime-200 shadow-sm"
                    : "text-white/45 hover:text-white/75"
                }`}
              >
                {option === "login" ? "Log in" : "Sign up"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-white/80"
              >
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="h-12 w-full rounded-xl border border-white/10 bg-[#11130f] px-4 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-lime-300/70 focus:ring-2 focus:ring-lime-300/15"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium text-white/80"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={6}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                className="h-12 w-full rounded-xl border border-white/10 bg-[#11130f] px-4 text-sm text-white outline-none transition placeholder:text-white/25 focus:border-lime-300/70 focus:ring-2 focus:ring-lime-300/15"
              />
            </div>

            {notice && (
              <p
                role={notice.type === "error" ? "alert" : "status"}
                aria-live="polite"
                className={`rounded-xl border px-4 py-3 text-sm leading-5 ${
                  notice.type === "error"
                    ? "border-red-400/20 bg-red-400/5 text-red-200"
                    : "border-lime-300/20 bg-lime-300/5 text-lime-200"
                }`}
              >
                {notice.text}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-lime-300 px-4 text-sm font-semibold text-[#171a12] transition hover:bg-lime-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                  ? "Log in"
                  : "Create account"}
            </button>
          </form>

          <p className="mt-7 text-center text-xs leading-5 text-white/35">
            By continuing, you agree to use ViralLens responsibly with your
            documents.
          </p>
        </section>
      </div>
    </main>
  );
}
