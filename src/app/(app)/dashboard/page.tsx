import { createClient, requireProfile } from "@/lib/supabase/server";
import { DashboardContent } from "@/components/dashboard/dashboard-content";
import {
  arrivalsQuery,
  paymentsDueQuery,
  remindersBeyondQuery,
  remindersWindowQuery,
  type WindowBounds,
} from "@/lib/data/dashboard-window";
import { FETCH_DAYS } from "@/components/dashboard/horizon";
import type { ArrivalRow, PaymentDueRow, Reminder } from "@/lib/types";
import { addDays } from "date-fns";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const now = new Date();

  // One fixed forward window; the period select filters it CLIENT-side so
  // changing it re-renders instantly (no server round trip per click). A period
  // reaching outside this window goes through lib/actions/dashboard.ts instead.
  //
  // Server-side "today" is deliberately the UTC day here: it is only a floor
  // for the arrivals query, and the client re-filters everything against the
  // viewer's own calendar day anyway.
  const horizon = addDays(now, FETCH_DAYS);
  const today = now.toISOString().slice(0, 10);
  const bounds: WindowBounds = {
    fromDate: null, // today-anchored: keeps overdue rows in the payload
    toDate: horizon.toISOString().slice(0, 10),
    fromIso: null,
    toIso: horizon.toISOString(),
    today,
  };

  const [
    { data: reminders, count: windowCount },
    { data: completedReminders },
    { count: laterCount },
    { data: statusCounts },
    { data: arrivals },
    { data: paymentsDue },
    { data: agents },
  ] = await Promise.all([
    remindersWindowQuery(supabase, bounds),
    // Older completions (1–7 days ago) live behind the "Show completed" toggle.
    supabase
      .from("reminders")
      .select("*, patients(full_name)")
      .not("done_at", "is", null)
      .gte("done_at", addDays(now, -7).toISOString())
      .order("done_at", { ascending: false })
      .limit(15),
    remindersBeyondQuery(supabase, bounds),
    supabase.rpc("patient_status_counts"),
    arrivalsQuery(supabase, bounds),
    paymentsDueQuery(supabase, bounds),
    supabase.from("profiles").select("id, name").eq("active", true),
  ]);

  const counts: Record<string, number> = {};
  for (const row of (statusCounts ?? []) as { status: string; count: number }[])
    counts[row.status] = Number(row.count);

  return (
    <DashboardContent
      firstName={profile.name.split(" ")[0]}
      statusCounts={counts}
      reminders={(reminders ?? []) as Reminder[]}
      completedReminders={(completedReminders ?? []) as Reminder[]}
      laterCount90={laterCount ?? 0}
      windowOverflow={Math.max(0, (windowCount ?? 0) - (reminders?.length ?? 0))}
      arrivals={(arrivals ?? []) as unknown as ArrivalRow[]}
      paymentsDue={(paymentsDue ?? []) as unknown as PaymentDueRow[]}
      agents={agents ?? []}
      currentUserId={profile.id}
    />
  );
}
