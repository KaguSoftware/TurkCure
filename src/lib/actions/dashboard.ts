"use server";

import { createClient, requireProfile } from "@/lib/supabase/server";
import {
  arrivalsQuery,
  paymentsDueQuery,
  remindersBeyondQuery,
  remindersWindowQuery,
  type WindowBounds,
} from "@/lib/data/dashboard-window";
import { MAX_CUSTOM_DAYS } from "@/components/dashboard/horizon";
import { DATE_ONLY_RE } from "@/lib/dates";
import type { ArrivalRow, PaymentDueRow, Reminder } from "@/lib/types";

/** One period's rows, in the exact shapes the dashboard page already passes down. */
export interface DashboardWindow {
  reminders: Reminder[];
  /** Exact in-window count, so the row cap can be surfaced. */
  windowCount: number;
  /** Open reminders due after the window — this period's "+N more" tail. */
  beyondCount: number;
  arrivals: ArrivalRow[];
  paymentsDue: PaymentDueRow[];
}

const DAY_MS = 86_400_000;

/**
 * Rows for a period that reaches outside the dashboard page's fixed forward
 * fetch (further ahead than 90 days, or starting in the past). Every period
 * inside that window is filtered client-side instead — this is deliberately
 * NOT a return to the `?days=` search-param refetch that was reverted for
 * being a round trip per click.
 *
 * ⚠️ The caller sends bounds it has ALREADY resolved, and this action does no
 * "today" or local-midnight math of its own: it runs in UTC on Vercel, so
 * re-deriving a local day here would silently shift every boundary by up to a
 * day for the viewer. The client owns the timezone.
 */
export async function fetchDashboardWindow(
  bounds: WindowBounds
): Promise<{ data?: DashboardWindow; error?: string }> {
  await requireProfile();

  // Client-callable, so validate rather than trust — a hand-called action must
  // not be able to ask for an unbounded scan.
  const { fromDate, toDate, fromIso, toIso, today } = bounds;
  const dayOk = (d: string | null) => d === null || DATE_ONLY_RE.test(d);
  const isoOk = (s: string | null) => s === null || Number.isFinite(Date.parse(s));
  if (!dayOk(fromDate) || !DATE_ONLY_RE.test(toDate) || !DATE_ONLY_RE.test(today))
    return { error: "Invalid period." };
  if (!isoOk(fromIso) || !Number.isFinite(Date.parse(toIso))) return { error: "Invalid period." };
  if (fromDate && fromDate > toDate) return { error: "Invalid period." };
  if (fromIso && Date.parse(fromIso) > Date.parse(toIso)) return { error: "Invalid period." };
  if (fromIso && (Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS > MAX_CUSTOM_DAYS)
    return { error: "That period is too long." };

  // Cookie client: RLS scopes the org from the caller's JWT, exactly as the
  // dashboard page does. An admin client here would bypass that and need every
  // query hand-fenced — a tenancy hazard for a plain read.
  const supabase = await createClient();

  const [win, beyond, arr, pay] = await Promise.all([
    remindersWindowQuery(supabase, bounds),
    remindersBeyondQuery(supabase, bounds),
    arrivalsQuery(supabase, bounds),
    paymentsDueQuery(supabase, bounds),
  ]);

  const failed = win.error ?? beyond.error ?? arr.error ?? pay.error;
  if (failed) {
    console.error("Dashboard period fetch failed", failed);
    return { error: "Could not load that period." };
  }

  const reminders = (win.data ?? []) as Reminder[];
  return {
    data: {
      reminders,
      windowCount: win.count ?? reminders.length,
      beyondCount: beyond.count ?? 0,
      arrivals: (arr.data ?? []) as unknown as ArrivalRow[],
      paymentsDue: (pay.data ?? []) as unknown as PaymentDueRow[],
    },
  };
}
