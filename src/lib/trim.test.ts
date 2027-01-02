import { afterEach, describe, expect, it } from "vitest";
import {
  formatTrimTime, fullTrack, moveTrimEdge, parseTrimTime, readTrackTrim, trimRange, writeTrackTrim
} from "./trim";

describe("track trim", () => {
  afterEach(() => localStorage.clear());

  it("preserves the source end across duration changes", () => {
    expect(trimRange({ start: 5, end: null }, 30.02)).toEqual({ start: 5, end: 30.02 });
    expect(trimRange({ start: 5, end: 31 }, 30)).toEqual({ start: 5, end: 30 });
    expect(trimRange({ start: 5, end: 4 }, 30)).toEqual({ start: 0, end: 30 });
  });

  it("limits both handles to a nonempty interval", () => {
    const range = { start: 2, end: 8 };
    expect(moveTrimEdge(range, "start", -1, 10).start).toBe(0);
    expect(moveTrimEdge(range, "start", 9, 10).start).toBeCloseTo(7.9);
    expect(moveTrimEdge(range, "end", 1, 10).end).toBeCloseTo(2.1);
    expect(moveTrimEdge(range, "end", 11, 10).end).toBe(10);
  });

  it("validates time inputs and rounds across minute boundaries", () => {
    expect(formatTrimTime(59.98)).toBe("1:00.0");
    expect(parseTrimTime("1:02.3", 70)).toBe(62.3);
    expect(parseTrimTime("5.25", 70)).toBe(5.25);
    for (const text of ["", "1:", "abc", "-1", "71"]) {
      expect(parseTrimTime(text, 70)).toBeNull();
    }
  });

  it("stores separate ranges per track and discards stale or malformed values", () => {
    const saved = { start: 3, end: 8 };
    writeTrackTrim("first", saved);
    expect(readTrackTrim("first", 10)).toEqual(saved);
    expect(readTrackTrim("second", 10)).toEqual(fullTrack);
    expect(readTrackTrim("first", 2)).toEqual(fullTrack);
    writeTrackTrim("first", fullTrack);
    expect(readTrackTrim("first", 10)).toEqual(fullTrack);
    localStorage.setItem("mimicopy:trim:first", "{");
    expect(readTrackTrim("first", 10)).toEqual(fullTrack);
  });
});
