import { describe, expect, it } from "vitest";

import { doseStatus, lastOccurrence, nextOccurrence, parseLocal } from "@/lib/schedule";

const at = (s: string) => parseLocal(s);

describe("reminder schedule", () => {
  it("a daily reminder repeats at the same time the next day once today's has passed", () => {
    expect(nextOccurrence(at("2026-11-01T08:00"), "DAILY", at("2026-11-14T09:30"))).toEqual(at("2026-11-15T08:00"));
  });

  it("a daily reminder still due later today stays today", () => {
    expect(nextOccurrence(at("2026-11-01T20:00"), "DAILY", at("2026-11-14T09:30"))).toEqual(at("2026-11-14T20:00"));
  });

  it("a weekly reminder repeats on the same weekday", () => {
    // Nov 2 2026 is a Monday; next Monday after Sat Nov 14 is Nov 16
    expect(nextOccurrence(at("2026-11-02T08:00"), "WEEKLY", at("2026-11-14T09:00"))).toEqual(at("2026-11-16T08:00"));
  });

  it("a monthly reminder on the 31st falls on the last day of shorter months", () => {
    expect(nextOccurrence(at("2026-01-31T08:00"), "MONTHLY", at("2026-02-10T00:00"))).toEqual(at("2026-02-28T08:00"));
  });

  it("a one-time reminder never repeats", () => {
    expect(nextOccurrence(at("2026-11-01T08:00"), "ONCE", at("2026-11-14T09:00"))).toEqual(at("2026-11-01T08:00"));
  });

  it("finds the most recent dose time for due alerts", () => {
    expect(lastOccurrence(at("2026-11-01T08:00"), "DAILY", at("2026-11-14T08:00:30"))).toEqual(at("2026-11-14T08:00"));
    expect(lastOccurrence(at("2026-11-20T08:00"), "DAILY", at("2026-11-14T08:00"))).toBeNull();
  });
});

describe("taken status", () => {
  const base = { reminder_time: "2026-11-01T08:00:00", frequency: "DAILY" as const, created_at: "2026-11-01T00:00:00Z" };
  const iso = (s: string) => parseLocal(s).toISOString();

  it("a daily dose marked taken this morning shows as taken", () => {
    const r = { ...base, isTaken: true, updated_at: iso("2026-11-14T08:05") };
    expect(doseStatus(r, at("2026-11-14T12:00")).status).toBe("taken");
  });

  it("the next day's dose is due again even though it was taken yesterday", () => {
    const r = { ...base, isTaken: true, updated_at: iso("2026-11-14T08:05") };
    expect(doseStatus(r, at("2026-11-15T08:30")).status).toBe("due");
  });

  it("taking a dose up to 3 hours early counts for that dose", () => {
    const r = { ...base, isTaken: true, updated_at: iso("2026-11-15T05:30") };
    expect(doseStatus(r, at("2026-11-15T08:30")).status).toBe("taken");
  });

  it("taking it more than 3 hours early does not count", () => {
    const r = { ...base, isTaken: true, updated_at: iso("2026-11-15T04:30") };
    expect(doseStatus(r, at("2026-11-15T08:30")).status).toBe("due");
  });

  it("a reminder whose first time hasn't come yet is upcoming", () => {
    const r = { ...base, reminder_time: "2026-11-20T08:00:00", isTaken: false, updated_at: null };
    expect(doseStatus(r, at("2026-11-14T08:00")).status).toBe("upcoming");
  });
});
