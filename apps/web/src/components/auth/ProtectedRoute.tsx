"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

type AuthStatus = "checking" | "authenticated" | "unauthenticated" | "error";

type ProtectedRouteProps = {
  children: ReactNode;
};

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const router = useRouter();
  const [authStatus, setAuthStatus] = useState<AuthStatus>("checking");
  const [hasResolvedInitialAuth, setHasResolvedInitialAuth] = useState(false);

  useEffect(() => {
    let isMounted = true;
    let receivedAuthEvent = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) {
        return;
      }

      if (event === "INITIAL_SESSION") {
        if (session) {
          receivedAuthEvent = true;
          setAuthStatus("authenticated");
          setHasResolvedInitialAuth(true);
        }
        return;
      }

      receivedAuthEvent = true;
      setAuthStatus(session ? "authenticated" : "unauthenticated");
      if (session) {
        setHasResolvedInitialAuth(true);
      }
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!isMounted) {
          return;
        }

        setHasResolvedInitialAuth(true);

        if (error) {
          if (receivedAuthEvent) {
            return;
          }

          console.error("Failed to check authentication session:", error);
          setAuthStatus("error");
          return;
        }

        if (data.session) {
          setAuthStatus("authenticated");
        } else if (!receivedAuthEvent) {
          setAuthStatus("unauthenticated");
        }
      })
      .catch((error: unknown) => {
        if (!isMounted) {
          return;
        }

        setHasResolvedInitialAuth(true);
        if (receivedAuthEvent) {
          return;
        }

        console.error("Failed to check authentication session:", error);
        setAuthStatus("error");
      });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (hasResolvedInitialAuth && authStatus === "unauthenticated") {
      router.replace("/login");
    }
  }, [authStatus, hasResolvedInitialAuth, router]);

  if (authStatus === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#11130f] px-6 text-white">
        <p role="alert" className="max-w-md text-center text-sm text-white/70">
          We couldn&apos;t verify your sign-in status. Please refresh the page
          and try again.
        </p>
      </main>
    );
  }

  if (authStatus !== "authenticated") {
    return (
      <main
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center bg-[#11130f] text-white"
      >
        <div className="flex items-center gap-3 text-sm text-white/60">
          <span
            aria-hidden="true"
            className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-lime-300"
          />
          Checking your session...
        </div>
      </main>
    );
  }

  return children;
}
