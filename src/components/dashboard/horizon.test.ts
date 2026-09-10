import { describe, expect, it } from "vitest";
import {
  DEFAULT_DAYS,
  FETCH_DAYS,
  HORIZON_OPTIONS,
  MAX_CUSTOM_DAYS,
  formatPeriod,
  isPresetPeriod,
  normalizePeriod,
  parsePeriod,
  resolvePeriod,
  serializePeriod,
  type DashboardPeriod,
} from "./horizon";
import { dueAtBusinessHour, localDay, parseDateOnly } from "@/lib/dates";

const DAY = 86_400_000;
// A fixed instant to resolve against. Assertions stay RELATIVE (derived with
// the same local-day helper) so they hold in any TZ — vitest sets none, and
// pinning one globally could move the react-pdf baseline gate.
const NOW = Date.parse("2026-09-10T12:00:00Z");

describe("resolvePeriod", () => {
  it("anchors a rolling day count at today and reaches N days out", () => {
    for (const days of HORIZON_OPTIONS) {
      const w = resolvePeriod({ kind: "days", days }, NOW);
      expect(w.fromDate).toBeNull();
      expect(w.fromMs).toBeNull();
      expect(w.toDate).toBe(localDay(NOW + days * DAY));
      expect(w.needsFetch).toBe(false);
    }
  });

  it("ends at the END of the last local day, not its midnight", () => {
    const w = resolvePeriod({ kind: "days", days: 14 }, NOW);
    expect(w.toMs).toBe(parseDateOnly(w.toDate).getTime() + DAY - 1);
    // The regression this fixes: a 09:00-Istanbul reminder on the final day
    // must fall inside the window rather than just past its edge.
    expect(Date.parse(dueAtBusinessHour(w.toDate))).toBeLessThanOrEqual(w.toMs);
  });

  it("keeps both bounds inclusive for a fixed range", () => {
    const w = resolvePeriod({ kind: "range", from: "2026-10-01", to: "2026-10-31" }, NOW);
    expect(w.fromMs).toBe(parseDateOnly("2026-10-01").getTime());
    expect(Date.parse(dueAtBusinessHour("2026-10-01"))).toBeGreaterThanOrEqual(w.fromMs!);
    expect(Date.parse(dueAtBusinessHour("2026-10-31"))).toBeLessThanOrEqual(w.toMs);
  });

  it("needs a fetch only past the forward window or before today", () => {
    expect(resolvePeriod({ kind: "days", days: FETCH_DAYS }, NOW).needsFetch).toBe(false);
    expect(resolvePeriod({ kind: "days", days: FETCH_DAYS + 1 }, NOW).needsFetch).toBe(true);

    const today = localDay(NOW);
    const inside = { kind: "range", from: today, to: localDay(NOW + 30 * DAY) } as const;
    expect(resolvePeriod(inside, NOW).needsFetch).toBe(false);
    // One day into the past is enough: past arrivals are not in the props at
    // all (the page clamps that query to >= today).
    const past = { kind: "range", from: localDay(NOW - DAY), to: today } as const;
    expect(resolvePeriod(past, NOW).needsFetch).toBe(true);
    const beyond = { kind: "range", from: today, to: localDay(NOW + (FETCH_DAYS + 1) * DAY) } as const;
    expect(resolvePeriod(beyond, NOW).needsFetch).toBe(true);
  });
});

describe("serialize / parse", () => {
  it("writes presets as the legacy bare number so older tabs still read them", () => {
    expect(serializePeriod({ kind: "days", days: 30 })).toBe("30");
    expect(parsePeriod("30")).toEqual({ kind: "days", days: 30 });
  });

  it("round-trips a free-typed count and a fixed range", () => {
    const cases: DashboardPeriod[] = [
      { kind: "days", days: 137 },
      { kind: "range", from: "2026-10-01", to: "2026-10-31" },
    ];
    for (const p of cases) expect(parsePeriod(serializePeriod(p))).toEqual(p);
  });

  it("rejects junk, hostile and out-of-range payloads", () => {
    for (const raw of [null, "", "{", "[]", '{"v":2,"period":{"kind":"days","days":7}}'])
      expect(parsePeriod(raw)).toBeNull();
    for (const days of [0, -5, 1.5, MAX_CUSTOM_DAYS + 1])
      expect(normalizePeriod({ kind: "days", days })).toBeNull();
    expect(normalizePeriod({ kind: "range", from: "2026-10-31", to: "2026-10-01" })).toBeNull();
    // Passes the regex but rolls over into March in Date.
    expect(normalizePeriod({ kind: "range", from: "2026-02-31", to: "2026-03-05" })).toBeNull();
    expect(normalizePeriod({ kind: "range", from: "2026-01-01", to: "2030-01-01" })).toBeNull();
    expect(normalizePeriod({ kind: "nope" })).toBeNull();
    expect(normalizePeriod(null)).toBeNull();
  });
});

describe("labels", () => {
  it("phrases a day count so it reads inside a sentence", () => {
    expect(formatPeriod({ kind: "days", days: DEFAULT_DAYS })).toEqual({
      short: "14 days",
      phrase: "the next 14 days",
    });
  });

  it("collapses a range to the shortest unambiguous form", () => {
    const short = (from: string, to: string) => formatPeriod({ kind: "range", from, to }).short;
    expect(short("2026-10-01", "2026-10-20")).toBe("1–20 Oct 2026");
    expect(short("2026-10-01", "2026-11-20")).toBe("1 Oct – 20 Nov 2026");
    expect(short("2026-12-01", "2027-01-03")).toBe("1 Dec 2026 – 3 Jan 2027");
    expect(short("2026-10-05", "2026-10-05")).toBe("5 Oct 2026");
  });

  it("knows which periods came from the dropdown", () => {
    expect(isPresetPeriod({ kind: "days", days: 30 })).toBe(true);
    expect(isPresetPeriod({ kind: "days", days: 37 })).toBe(false);
    expect(isPresetPeriod({ kind: "range", from: "2026-10-01", to: "2026-10-02" })).toBe(false);
  });
});
