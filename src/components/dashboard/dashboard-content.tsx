"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, PATIENT_STATUS_LABEL, PATIENT_STATUS_TONE } from "@/components/ui/badge";
import { Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { RemindersPanel } from "@/components/dashboard/reminders-panel";
import { PeriodDialog } from "@/components/dashboard/period-dialog";
import {
  DEFAULT_DAYS,
  FETCH_DAYS,
  HORIZON_OPTIONS,
  formatPeriod,
  isPresetPeriod,
  parsePeriod,
  resolvePeriod,
  serializePeriod,
  type DashboardPeriod,
} from "@/components/dashboard/horizon";
import { fetchDashboardWindow, type DashboardWindow } from "@/lib/actions/dashboard";
import { isReminderOverdue, localDay } from "@/lib/dates";
import { formatDate, formatMoney } from "@/lib/utils";
import { PATIENT_STATUSES, type ArrivalRow, type PaymentDueRow, type Reminder } from "@/lib/types";

const PERIOD_STORAGE_KEY = "tc:dashboard-days";
const PAYMENTS_SHOWN = 15;

/** Remote rows win; prop rows fill the gaps. The server-rendered props are
 *  always today-anchored, so they stay the authoritative source of overdue rows
 *  even while a remote window is showing — overdue never depends on a fetch. */
function mergeById<T extends { id: string }>(primary: T[], fallback: T[]): T[] {
  const by = new Map(primary.map((r) => [r.id, r]));
  for (const r of fallback) if (!by.has(r.id)) by.set(r.id, r);
  return [...by.values()];
}

/**
 * Everything below the top bar. The server fetches ONE fixed forward window and
 * the period select filters it locally, so switching periods re-renders
 * instantly. Only a period reaching outside that window (further ahead than
 * FETCH_DAYS, or starting in the past) costs a server round trip — deliberately
 * not a return to the reverted per-click `?days=` refetch. The choice is
 * remembered in localStorage (adopted in an effect — this component is SSR'd,
 * so reading storage during the first render would mismatch hydration).
 */
export function DashboardContent({
  firstName,
  statusCounts,
  reminders,
  completedReminders,
  laterCount90,
  windowOverflow,
  arrivals,
  paymentsDue,
  agents,
  currentUserId,
}: {
  firstName: string;
  statusCounts: Record<string, number>;
  /** Open (+ recently completed) reminders within the fixed forward window. */
  reminders: Reminder[];
  completedReminders: Reminder[];
  /** Open reminders due beyond the fixed forward fetch. */
  laterCount90: number;
  /** Within-window rows the row cap dropped (0 when nothing was cut). */
  windowOverflow: number;
  arrivals: ArrivalRow[];
  paymentsDue: PaymentDueRow[];
  agents: { id: string; name: string }[];
  currentUserId: string;
}) {
  const [period, setPeriod] = React.useState<DashboardPeriod>({
    kind: "days",
    days: DEFAULT_DAYS,
  });
  const [editorOpen, setEditorOpen] = React.useState(false);
  React.useEffect(() => {
    const stored = parsePeriod(window.localStorage.getItem(PERIOD_STORAGE_KEY));
    if (stored) setPeriod(stored);
  }, []);
  function pickPeriod(next: DashboardPeriod) {
    setPeriod(next);
    try {
      window.localStorage.setItem(PERIOD_STORAGE_KEY, serializePeriod(next));
    } catch {
      // storage unavailable — the select still works for this visit
    }
  }

  // One minute tick. The window used to be memoized on the period alone, so it
  // froze at mount: a tab left open overnight kept yesterday's bounds and stale
  // overdue flags. The panel already re-evaluates its own badges this way.
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const win = React.useMemo(() => resolvePeriod(period, nowMs), [period, nowMs]);
  const label = React.useMemo(() => formatPeriod(period), [period]);
  const today = React.useMemo(() => localDay(nowMs), [nowMs]);

  // ---- Rows for a window that reaches outside the fixed fetch ----
  const [remote, setRemote] = React.useState<{ key: string; data: DashboardWindow } | null>(null);
  const [fetching, setFetching] = React.useState(false);
  const [fetchFailed, setFetchFailed] = React.useState(false);
  // Keyed on the resolved window, not the period: two periods resolving to the
  // same window share a response, and a midnight roll re-keys once rather than
  // every minute. The props generation joins the key so a revalidated page
  // refreshes a remote window too.
  const propsGen = React.useRef(0);
  React.useEffect(() => {
    propsGen.current += 1;
  }, [reminders, arrivals, paymentsDue]);
  const fetchKey = win.needsFetch
    ? `${win.fromDate ?? "-"}|${win.toDate}|${propsGen.current}`
    : null;

  React.useEffect(() => {
    if (fetchKey === null) return;
    let cancelled = false;
    setFetching(true);
    setFetchFailed(false);
    fetchDashboardWindow({
      fromDate: win.fromDate,
      toDate: win.toDate,
      // Resolved here, never in the action: it runs in UTC on Vercel, so
      // re-deriving a local day there would shift every bound by up to a day.
      fromIso: win.fromMs === null ? null : new Date(win.fromMs).toISOString(),
      toIso: new Date(win.toMs).toISOString(),
      today,
    })
      .then((res) => {
        if (cancelled) return; // a newer window won the race
        if (res.data) setRemote({ key: fetchKey, data: res.data });
        else {
          setFetchFailed(true);
          toast.error(res.error ?? "Could not load that period.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchFailed(true);
          toast.error("Could not load that period.");
        }
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
    // Every bound is folded into fetchKey; depending on `win` would refire on
    // every minute tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey]);

  // Only trust remote rows for the window they were actually fetched for.
  const active = remote && remote.key === fetchKey ? remote.data : null;

  // ---- The three period filters ----
  // Reminders compare INSTANTS (due_at is a timestamptz — PostgREST's "+00:00"
  // and toISOString's ".000Z" are not lexicographically co-comparable), with
  // bounds derived from the same local-day pair the date columns use.
  const shownReminders = React.useMemo(() => {
    const rows = active ? mergeById(active.reminders, reminders) : reminders;
    return rows
      .filter((r) => {
        const due = Date.parse(r.due_at);
        const inWindow = due <= win.toMs && (win.fromMs === null || due >= win.fromMs);
        // Overdue is never filtered out: a period is a lens on what is coming,
        // not permission to hide something already missed.
        return inWindow || (!r.done_at && isReminderOverdue(r.due_at, nowMs));
      })
      .sort((a, b) => a.due_at.localeCompare(b.due_at));
  }, [active, reminders, win, nowMs]);

  // Arrivals get a STRICT lower bound, unlike reminders and payments: an
  // arrival that already happened is history, not something to action.
  const shownArrivals = React.useMemo(() => {
    const rows = active ? active.arrivals : arrivals;
    return rows
      .filter(
        (a) =>
          a.arrival_date <= win.toDate && (win.fromDate === null || a.arrival_date >= win.fromDate)
      )
      .sort((a, b) => a.arrival_date.localeCompare(b.arrival_date));
  }, [active, arrivals, win]);

  const shownPayments = React.useMemo(() => {
    const rows = active ? mergeById(active.paymentsDue, paymentsDue) : paymentsDue;
    return rows
      .filter(
        (p) =>
          (p.due_date <= win.toDate && (win.fromDate === null || p.due_date >= win.fromDate)) ||
          p.due_date < today // overdue money always shows
      )
      // Sort before slicing: a merged list is no longer in the server's order.
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .slice(0, PAYMENTS_SHOWN);
  }, [active, paymentsDue, win, today]);

  // ---- Reminders the current lens excludes, so they are never invisible ----
  const laterCount = React.useMemo(() => {
    const shownIds = new Set(shownReminders.map((r) => r.id));
    const sourceRows = active ? mergeById(active.reminders, reminders) : reminders;
    // The far tail. laterCount90 only knows about rows past the fixed fetch,
    // which stops being "later" once the window itself reaches past it.
    const tail = active ? active.beyondCount : laterCount90;
    const cap = active ? Math.max(0, active.windowCount - active.reminders.length) : windowOverflow;
    // Loaded but excluded, capped at the window's end so a row past `to` is not
    // also counted in `tail`.
    const excluded = sourceRows.filter(
      (r) => !r.done_at && !shownIds.has(r.id) && Date.parse(r.due_at) <= win.toMs
    ).length;
    // Locally nothing counts the selection→fetch-edge band, so add it.
    const afterWindow = active
      ? 0
      : reminders.filter((r) => !r.done_at && Date.parse(r.due_at) > win.toMs).length;
    return tail + cap + excluded + afterWindow;
  }, [shownReminders, active, reminders, laterCount90, windowOverflow, win]);

  // Overdue rows kept in view from before a future-starting window, so the
  // "never hidden" promise is stated rather than merely implied.
  const overdueBefore = React.useMemo(() => {
    if (win.fromMs === null || !win.fromDate || win.fromDate <= today) return 0;
    return shownReminders.filter((r) => !r.done_at && Date.parse(r.due_at) < win.fromMs!).length;
  }, [shownReminders, win, today]);

  const isPast = win.fromDate !== null && win.fromDate < today;

  return (
    <>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        subtitle="Here is what needs your attention"
      >
        <div className="flex w-full items-center gap-2 sm:w-auto">
          {fetching && <Loader2 className="size-4 shrink-0 animate-spin text-muted" />}
          <Select
            aria-label="Time period"
            className="w-full sm:w-48"
            value={isPresetPeriod(period) && period.kind === "days" ? String(period.days) : "custom"}
            onChange={(e) =>
              e.target.value === "custom"
                ? setEditorOpen(true)
                : pickPeriod({ kind: "days", days: Number(e.target.value) })
            }
          >
            {HORIZON_OPTIONS.map((d) => (
              <option key={d} value={String(d)}>
                Next {d} days
              </option>
            ))}
            {/* Always present: a controlled Select whose value matches no option
                renders "—", so this entry doubles as the current-value row and
                carries the active label. */}
            <option value="custom">
              {isPresetPeriod(period) ? "Custom…" : `Custom · ${label.short}`}
            </option>
          </Select>
        </div>
      </PageHeader>

      <PeriodDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        period={period}
        onApply={(p) => {
          pickPeriod(p);
          setEditorOpen(false);
        }}
      />

      {fetchFailed && (
        <p className="mb-4 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          Could not load this period — showing what is already loaded (the next {FETCH_DAYS} days).
        </p>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {PATIENT_STATUSES.map((s) => (
          <Link key={s} href={`/patients?focus=${s}`}>
            <Card className="hover-lift">
              <CardContent className="pt-4">
                <p className="text-2xl font-bold tabular-nums">{statusCounts[s] ?? 0}</p>
                <Badge tone={PATIENT_STATUS_TONE[s]} className="mt-1">
                  {PATIENT_STATUS_LABEL[s]}
                </Badge>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <RemindersPanel
            reminders={shownReminders}
            completedReminders={completedReminders}
            agents={agents}
            currentUserId={currentUserId}
            periodPhrase={label.phrase}
            laterCount={laterCount}
            overdueBefore={overdueBefore}
          />
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              {/* "Upcoming" would be a lie for a window that starts in the past. */}
              <CardTitle>
                {isPast ? "Arrivals" : "Upcoming arrivals"} ({label.short})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3" aria-busy={fetching}>
              {shownArrivals.length === 0 && (
                <p className="py-4 text-center text-sm text-muted">No arrivals scheduled.</p>
              )}
              {shownArrivals.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/patients/${c.patients?.id}`}
                      className="block truncate text-sm font-medium hover:text-primary"
                    >
                      {c.patients?.full_name}
                    </Link>
                    <p className="text-xs text-muted">
                      {c.operation_types?.name ?? "Operation TBD"}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-primary">
                    {formatDate(c.arrival_date)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payments due &amp; overdue</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3" aria-busy={fetching}>
              {shownPayments.length === 0 && (
                <p className="py-4 text-center text-sm text-muted">Nothing due. 🎉</p>
              )}
              {shownPayments.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/patients/${p.cases?.patient_id}`}
                      className="block truncate text-sm font-medium hover:text-primary"
                    >
                      {p.cases?.patients?.full_name ?? "Case"}
                    </Link>
                    <p className="text-xs text-muted">
                      {p.direction === "in" ? "From patient" : `To ${p.counterparty_type}`} · due{" "}
                      {formatDate(p.due_date)}
                    </p>
                  </div>
                  <span
                    className={
                      "shrink-0 text-sm font-semibold " +
                      (p.direction === "in" ? "text-success" : "text-warning")
                    }
                  >
                    {p.direction === "in" ? "+" : "−"}
                    {formatMoney(Number(p.amount), p.currency)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
