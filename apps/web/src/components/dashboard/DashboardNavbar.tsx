"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";

const navigationLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/chat", label: "Chat" },
] as const;

export default function DashboardNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const logoutErrorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  function dismissLogoutError() {
    if (logoutErrorTimeoutRef.current !== null) {
      clearTimeout(logoutErrorTimeoutRef.current);
      logoutErrorTimeoutRef.current = null;
    }
    setLogoutError(null);
  }

  function showLogoutError(message: string) {
    dismissLogoutError();
    setLogoutError(message);
    logoutErrorTimeoutRef.current = setTimeout(() => {
      setLogoutError(null);
      logoutErrorTimeoutRef.current = null;
    }, 5000);
  }

  useEffect(
    () => () => {
      if (logoutErrorTimeoutRef.current !== null) {
        clearTimeout(logoutErrorTimeoutRef.current);
      }
    },
    [],
  );

  async function handleLogout() {
    setIsLoggingOut(true);
    dismissLogoutError();

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        showLogoutError(error.message);
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Failed to sign out:", error);
      showLogoutError("Unable to log out. Please try again.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <header className="border-b border-white/8">
      <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-4 sm:gap-6 sm:px-7">
        <Link
          href="/dashboard"
          className="flex shrink-0 items-center gap-2"
          aria-label="ViralLens dashboard"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300 text-sm font-bold text-[#171a12]">
            V
          </span>
          <span className="font-semibold tracking-tight">ViralLens</span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="ml-auto flex items-center gap-1"
        >
          {navigationLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={`rounded-lg px-2.5 py-2 text-xs font-medium transition sm:px-3.5 sm:text-sm ${
                pathname === href
                  ? "bg-white/8 text-lime-200"
                  : "text-white/65 hover:bg-white/5 hover:text-white"
              }`}
            >
              {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="rounded-lg border border-white/12 px-2.5 py-2 text-xs font-medium text-white/70 transition hover:border-white/25 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-sm"
          >
            {isLoggingOut ? "Logging out..." : "Log out"}
          </button>
        </nav>
      </div>
      {logoutError && (
        <p
          role="alert"
          className="mx-auto max-w-[1440px] px-4 pb-3 text-sm text-red-200 sm:px-7"
        >
          {logoutError}
        </p>
      )}
    </header>
  );
}
