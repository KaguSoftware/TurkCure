/**
 * The three period-dependent dashboard queries, in one place.
 *
 * The dashboard page fetches a fixed forward window and the period select
 * filters it client-side; a period reaching outside that window re-runs these
 * same queries through `lib/actions/dashboard.ts`. Both callers MUST use
 * identical select lists — drift is silent and ugly (drop `patients(full_name)`
 * and the row renders "Case" instead of a patient's name), which is the whole
 * reason these are shared rather than written twice.
 *
 * Plain module, not "use server": a server component imports it.
 */
import type { createClient } from "@/lib/supabase/server";
import { WINDOW_ROW_CAP } from "@/components/dashboard/horizon";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Absolute bounds for one window. Date-only bounds drive the date columns;
 *  the instants drive `due_at` (a timestamptz). A null lower bound means
 *  "today-anchored", which keeps overdue rows in the payload. */
export interface WindowBounds {
  fromDate: string | null;
  toDate: string;
  fromIso: string | null;
  toIso: string;
  /** The viewer's today — the arrivals floor when there is no lower bound. */
  today: string;
}

/**
 * Open reminders, plus ones checked off within the last 24h (they stay visible,
 * struck through, until a day has passed). `count: "exact"` so rows the row cap
 * crowds out can be surfaced in the "+N more" line instead of silently missing.
 */
export function remindersWindowQuery(supabase: Client, b: WindowBounds) {
  const doneFloor = new Date(Date.now() - 86_400_000).toISOString();
  const q = supabase
    .from("reminders")
    .select("*, patients(full_name)", { count: "exact" })
    .or(`done_at.is.null,done_at.gte.${doneFloor}`)
    .lte("due_at", b.toIso)
    .order("due_at")
    .limit(WINDOW_ROW_CAP);
  return b.fromIso ? q.gte("due_at", b.fromIso) : q;
}

/** Open reminders past the window's upper bound — the "+N more" tail. */
export function remindersBeyondQuery(supabase: Client, b: WindowBounds) {
  return supabase
    .from("reminders")
    .select("id", { count: "exact", head: true })
    .is("done_at", null)
    .gt("due_at", b.toIso);
}

export function arrivalsQuery(supabase: Client, b: WindowBounds) {
  return supabase
    .from("cases")
    .select("id, arrival_date, surgery_date, patients(id, full_name), operation_types(name)")
    // Floors at the window start, not unconditionally at today: a period that
    // reaches into the past exists precisely to show the arrivals in it.
    .gte("arrival_date", b.fromDate ?? b.today)
    .lte("arrival_date", b.toDate)
    .order("arrival_date")
    .limit(WINDOW_ROW_CAP);
}

export function paymentsDueQuery(supabase: Client, b: WindowBounds) {
  const q = supabase
    .from("payments")
    .select("*, cases(patient_id, patients(full_name))")
    .neq("status", "paid")
    .not("due_date", "is", null)
    .lte("due_date", b.toDate)
    .order("due_date")
    .limit(WINDOW_ROW_CAP);
  return b.fromDate ? q.gte("due_date", b.fromDate) : q;
}
