"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/Button";
import { ApiError, me, signOut, type User } from "@/lib/api";

// The frame around every signed-in page: checks the session, then renders the header and the page.
// `wide` gives a page with a chart more room; forms and lists read better at the default width.
export function AppShell({ wide = false, children }: { wide?: boolean; children: (user: User) => ReactNode }) {
  const [, setLocation] = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    // The backend is the real auth check; proxy.ts only looks at whether the cookie exists.
    me().then(setUser, async (error) => {
      // Only a real 401 means the session is gone. For anything else (API down) we keep the
      // cookie: redirecting would loop, since proxy.ts sends cookie holders back here.
      if (!(error instanceof ApiError && error.status === 401)) {
        setUnreachable(true);
        return;
      }
      // Clear the stale cookie first, otherwise proxy.ts would bounce /login straight back here.
      await signOut().catch(() => {});
      setLocation("/login", { replace: true });
    });
  }, [setLocation]);

  async function onSignOut() {
    await signOut().catch(() => {});
    setLocation("/login", { replace: true });
  }

  if (unreachable) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 text-muted">
        <p role="alert">Can&apos;t reach the server right now.</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </main>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader user={user} onSignOut={onSignOut} />
      {user ? (
        <main className={`mx-auto w-full flex-1 px-6 py-10 ${wide ? "max-w-6xl" : "max-w-4xl"}`}>{children(user)}</main>
      ) : (
        <main className="flex flex-1 items-center justify-center text-muted">Loading…</main>
      )}
    </div>
  );
}
