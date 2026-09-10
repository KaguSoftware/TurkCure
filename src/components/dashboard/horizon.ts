// Plain module (no "use client") so the server page and the "use server" action
// can read these values — non-component exports of a client module arrive in
// RSC as client-reference proxies, and `.includes` on one throws.
import { DATE_ONLY_RE, localDay, parseDateOnly } from "@/lib/dates";

export const HORIZON_OPTIONS = [7, 14, 30, 60, 90] as const;
export const DEFAULT_DAYS = 14;
/** The dashboard page's fixed forward fetch. A window reaching outside it
 *  cannot be served from the loaded props and needs the server action. */
export const FETCH_DAYS = 90;
/** Widest span we will ask the DB for — keeps the 60-row caps and copy sane. */
export const MAX_CUSTOM_DAYS = 730;
/** Rows kept per list; matches the page's own query limits. */
export const WINDOW_ROW_CAP = 60;

const DAY_MS = 86_400_000;

/**
 * `days` covers BOTH the presets and a free-typed count — they are the same
 * thing, a ROLLING window re-resolved from today on every render, which is why
 * a remembered "next 45 days" is still right tomorrow. Collapsing them also
 * makes an unrepresentable `{kind:"preset", days:37}` impossible. `range` is a
 * FIXED inclusive pair of calendar days and deliberately does not move.
 */
export type DashboardPeriod =
  | { kind: "days"; days: number }
  | { kind: "range"; from: string; to: string };

/** Is this period one of the dropdown's presets? Derived, never stored. */
export function isPresetPeriod(p: DashboardPeriod): boolean {
  return p.kind === "days" && (HORIZON_OPTIONS as readonly number[]).includes(p.days);
}

export interface PeriodWindow {
  /** Inclusive lower bound as a local calendar day; null = today-anchored. */
  fromDate: string | null;
  /** Inclusive upper bound as a local calendar day. */
  toDate: string;
  /** Local midnight of fromDate; null when the window is today-anchored. */
  fromMs: number | null;
  /** Local END of toDate, so a 09:00 reminder on the last day is inside it. */
  toMs: number;
  /** The window reaches outside the page's fixed forward fetch. */
  needsFetch: boolean;
}

/**
 * A period plus "now" → absolute bounds, in the viewer's LOCAL calendar day.
 *
 * Local day (not the UTC slice this replaced, and not Istanbul): the DatePicker
 * emits local days and highlights local today, so any other convention makes
 * the applied filter mean a different date than the one the user clicked. It is
 * also already what the reminders panel's own due-from/to filters use.
 */
export function resolvePeriod(period: DashboardPeriod, nowMs = Date.now()): PeriodWindow {
  const today = localDay(nowMs);
  const [fromDate, toDate] =
    period.kind === "days"
      ? [null, localDay(nowMs + period.days * DAY_MS)]
      : [period.from, period.to];
  const fromMs = fromDate ? parseDateOnly(fromDate).getTime() : null;
  // End of the local day: local midnight would drop the whole final day, and
  // the old `now + N*24h` cut the last day off mid-afternoon.
  const toMs = parseDateOnly(toDate).getTime() + DAY_MS - 1;
  // Fixed-width "YYYY-MM-DD" strings ARE lexicographically comparable. (The
  // ban on string comparison applies to timestamptz, where PostgREST's
  // "+00:00" and toISOString's ".000Z" are not co-comparable.)
  const needsFetch =
    toDate > localDay(nowMs + FETCH_DAYS * DAY_MS) || (fromDate !== null && fromDate < today);
  return { fromDate, toDate, fromMs, toMs, needsFetch };
}

const PERIOD_V = 1;

export function serializePeriod(p: DashboardPeriod): string {
  // Presets keep writing the BARE NUMBER the previous build wrote, so an older
  // tab (or a rollback) still reads the 99% case instead of losing the choice.
  if (isPresetPeriod(p) && p.kind === "days") return String(p.days);
  return JSON.stringify({ v: PERIOD_V, period: p });
}

export function parsePeriod(raw: string | null): DashboardPeriod | null {
  if (!raw) return null;
  // Legacy payload: a bare number of days.
  if (/^\d+$/.test(raw)) return normalizePeriod({ kind: "days", days: Number(raw) });
  try {
    const parsed = JSON.parse(raw) as { v?: number; period?: unknown };
    if (parsed?.v !== PERIOD_V) return null;
    return normalizePeriod(parsed.period);
  } catch {
    // Corrupt or hand-edited — fall back to the default silently.
    return null;
  }
}

/** Total validation: anything not provably a sane period becomes null. Also the
 *  server action's guard, so a hand-called action can't ask for a huge scan. */
export function normalizePeriod(p: unknown): DashboardPeriod | null {
  if (!p || typeof p !== "object") return null;
  const q = p as Record<string, unknown>;
  if (q.kind === "days") {
    const d = Number(q.days);
    return Number.isInteger(d) && d >= 1 && d <= MAX_CUSTOM_DAYS
      ? { kind: "days", days: d }
      : null;
  }
  if (q.kind === "range") {
    const from = String(q.from ?? "");
    const to = String(q.to ?? "");
    if (!DATE_ONLY_RE.test(from) || !DATE_ONLY_RE.test(to) || from > to) return null;
    // "2026-02-31" passes the regex but rolls over in Date — round-trip it out.
    if (localDay(parseDateOnly(from).getTime()) !== from) return null;
    if (localDay(parseDateOnly(to).getTime()) !== to) return null;
    const span = (parseDateOnly(to).getTime() - parseDateOnly(from).getTime()) / DAY_MS + 1;
    return span <= MAX_CUSTOM_DAYS ? { kind: "range", from, to } : null;
  }
  return null;
}

/** `short` labels the control; `phrase` slots into a sentence. */
export function formatPeriod(p: DashboardPeriod): { short: string; phrase: string } {
  if (p.kind === "days") {
    return { short: `${p.days} days`, phrase: `the next ${p.days} days` };
  }
  const short = formatRange(p.from, p.to);
  return { short, phrase: short };
}

/** "1–20 Oct 2026" · "1 Oct – 20 Nov 2026" · "1 Dec 2026 – 3 Jan 2027" */
function formatRange(from: string, to: string): string {
  const a = parseDateOnly(from);
  const b = parseDateOnly(to);
  const day = (d: Date) => String(d.getDate());
  const mon = (d: Date) => d.toLocaleDateString("en-GB", { month: "short" });
  const year = (d: Date) => String(d.getFullYear());
  if (from === to) return `${day(a)} ${mon(a)} ${year(a)}`;
  if (year(a) === year(b)) {
    return mon(a) === mon(b)
      ? `${day(a)}–${day(b)} ${mon(b)} ${year(b)}`
      : `${day(a)} ${mon(a)} – ${day(b)} ${mon(b)} ${year(b)}`;
  }
  return `${day(a)} ${mon(a)} ${year(a)} – ${day(b)} ${mon(b)} ${year(b)}`;
}
