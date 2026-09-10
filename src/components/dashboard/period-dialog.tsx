"use client";

import * as React from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input } from "@/components/ui/input";
import { localDay } from "@/lib/dates";
import {
  DEFAULT_DAYS,
  MAX_CUSTOM_DAYS,
  formatPeriod,
  normalizePeriod,
  resolvePeriod,
  type DashboardPeriod,
} from "@/components/dashboard/horizon";

export function PeriodDialog({
  open,
  onClose,
  period,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  period: DashboardPeriod;
  onApply: (p: DashboardPeriod) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Custom period">
      {/* Dialog unmounts its children, so the form seeds fresh from the active
          period on every open — no reset effect to keep in sync. */}
      <PeriodForm period={period} onApply={onApply} onCancel={onClose} />
    </Dialog>
  );
}

function PeriodForm({
  period,
  onApply,
  onCancel,
}: {
  period: DashboardPeriod;
  onApply: (p: DashboardPeriod) => void;
  onCancel: () => void;
}) {
  // Which block the user touched last wins. Auto-syncing the two fights the
  // user: typing 45 and then nudging a date would silently change both.
  const [mode, setMode] = React.useState<"count" | "range">(
    period.kind === "range" ? "range" : "count"
  );
  const [count, setCount] = React.useState(
    period.kind === "days" ? String(period.days) : String(DEFAULT_DAYS)
  );
  const [from, setFrom] = React.useState(
    period.kind === "range" ? period.from : localDay(Date.now())
  );
  const [to, setTo] = React.useState(period.kind === "range" ? period.to : "");

  const draft: DashboardPeriod =
    mode === "count" ? { kind: "days", days: Number(count) } : { kind: "range", from, to };
  const valid = normalizePeriod(draft);

  const error =
    mode === "count"
      ? !/^\d+$/.test(count.trim())
        ? "Enter a whole number of days."
        : !valid
          ? `Pick between 1 and ${MAX_CUSTOM_DAYS} days.`
          : null
      : !from || !to
        ? "Pick both dates."
        : from > to
          ? "The start date must come before the end date."
          : !valid
            ? `That range is longer than ${MAX_CUSTOM_DAYS} days.`
            : null;

  // The preview earns its place: it is the only way to see that a day count
  // keeps rolling forward, and that a wide window costs a server round trip.
  const preview = React.useMemo(() => {
    if (!valid) return null;
    const w = resolvePeriod(valid);
    return `Shows ${formatPeriod(valid).short}${w.needsFetch ? " · loads from the server" : ""}`;
  }, [valid]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (valid) onApply(valid);
  }

  const block = (active: boolean) =>
    "rounded-lg border p-3 transition-colors " +
    (active ? "border-primary/40 bg-primary-soft/25" : "border-border");

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className={block(mode === "count")}>
        <Field label="Next N days" hint="Counts from today and stays current.">
          <Input
            inputMode="numeric"
            className="w-32"
            value={count}
            onChange={(e) => {
              setCount(e.target.value);
              setMode("count");
            }}
          />
        </Field>
      </div>

      <div className="flex items-center gap-3 text-xs text-muted-light">
        <span className="h-px flex-1 bg-border" />
        or exact dates
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className={block(mode === "range")}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="From">
            <DatePicker
              value={from}
              onChange={(v) => {
                setFrom(v);
                setMode("range");
              }}
            />
          </Field>
          <Field label="To">
            <DatePicker
              value={to}
              onChange={(v) => {
                setTo(v);
                setMode("range");
              }}
            />
          </Field>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">{error}</p>
      ) : (
        <p className="text-xs text-muted">{preview}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!!error}>
          Apply
        </Button>
      </div>
    </form>
  );
}
