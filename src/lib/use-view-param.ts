"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Deep-linkable view state that does NOT cost a server round trip.
 *
 * `router.replace()` is a real navigation: Next refetches the route's RSC
 * payload, which re-runs the server component and every query in it. For a
 * param the server never reads — a tab, a selected case, a board/table toggle —
 * that is a full page render (~1 network round trip; measured ~900ms against
 * this Supabase project, whose bare latency is ~320ms per request) to render
 * data the client already has in props. That was the whole cost of switching
 * tabs.
 *
 * So the value lives in React state (instant, and rendering never depends on
 * the router noticing) and is mirrored into the URL with
 * `window.history.replaceState`, which Next supports for shallow updates and
 * which issues no request. Refresh, deep links and copy-paste still work
 * because the initial state is read from the URL.
 *
 * ⚠️ Only for params the SERVER does not read. `/patients` genuinely filters,
 * sorts and paginates server-side from `?q=`/`?sort=`/`?page=`/…, so those must
 * stay `router.replace()` — a shallow update there would change the URL and
 * leave the rows stale. Like `router.replace`, this adds no history entry, so
 * the back button behaves exactly as before.
 */
export function useViewParam<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
  /** Maps a legacy/aliased URL value onto a current one. */
  normalize?: (raw: string) => T | null
): [T, (next: T) => void] {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const fromUrl = React.useCallback(
    (raw: string | null): T => {
      if (raw && (allowed as readonly string[]).includes(raw)) return raw as T;
      return (raw && normalize?.(raw)) || fallback;
      // `allowed`/`normalize` are stable literals at every call site.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [fallback]
  );

  // Seeded from the URL, then owned locally. Reading the URL during the first
  // render is safe here (unlike localStorage) because the server rendered the
  // same query string, so there is nothing to mismatch.
  const [value, setValue] = React.useState<T>(() => fromUrl(searchParams.get(key)));

  const set = React.useCallback(
    (next: T) => {
      setValue(next);
      writeParams(pathname, { [key]: next === fallback ? null : next });
    },
    [pathname, key, fallback]
  );

  return [value, set];
}

/**
 * Mirror params into the current URL with no navigation. Reads the live query
 * string off `location` rather than a captured snapshot, so two shallow writes
 * in the same tick can't clobber each other.
 */
export function writeParams(pathname: string, updates: Record<string, string | null>) {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === "") params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString();
  window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
}
