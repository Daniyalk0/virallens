"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    let isMounted = true;
    let receivedAuthEvent = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted || event === "INITIAL_SESSION") {
        return;
      }

      receivedAuthEvent = true;
      router.replace(session ? "/dashboard" : "/login");
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!isMounted || receivedAuthEvent) {
          return;
        }

        if (error) {
          console.error("Failed to check authentication session:", error);
          router.replace("/login");
          return;
        }

        router.replace(data.session ? "/dashboard" : "/login");
      })
      .catch((error: unknown) => {
        if (!isMounted || receivedAuthEvent) {
          return;
        }

        console.error("Failed to check authentication session:", error);
        router.replace("/login");
      });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  return (
    <main
      role="status"
      aria-live="polite"
      className="flex min-h-screen items-center justify-center bg-[#11130f] text-[#f4f5ef]"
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
