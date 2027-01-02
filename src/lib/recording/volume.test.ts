import { clampTakeDb, limitTakePeak, takeGain } from "./volume";
import { calibrationKey, readCalibration, readCountIn, writeCalibration } from "./storage";

describe("take playback volume", () => {
  it("defaults earlier takes to unity and allows 100x gain", () => {
    expect(clampTakeDb(undefined)).toBe(0);
    expect(takeGain(NaN)).toBe(1);
    expect(takeGain(20)).toBe(10);
    expect(takeGain(40)).toBe(100);
    expect(takeGain(90)).toBe(100);
    expect(takeGain(-40)).toBeCloseTo(0.01);
  });

  it("passes quiet samples through and rounds off peaks without changing polarity", () => {
    expect(limitTakePeak(0.007 * takeGain(40))).toBeCloseTo(0.7);
    expect(limitTakePeak(-0.5)).toBe(-0.5);
    expect(limitTakePeak(0.9)).toBeGreaterThan(0.8);
    expect(limitTakePeak(0.9)).toBeLessThan(0.9);
    expect(limitTakePeak(-100)).toBeGreaterThanOrEqual(-1);
  });
});

describe("recording preferences", () => {
  afterEach(() => localStorage.clear());

  it("keeps signed manual corrections with the measured value across sessions", () => {
    const input = { getSettings: () => ({ deviceId: "id" }), label: "mic" } as MediaStreamTrack;
    const devices = (groupId: string) => [{ kind: "audiooutput", deviceId: "default", label: "out", groupId } as MediaDeviceInfo];
    const key = calibrationKey(input, devices("session1"), 48000);
    const old = calibrationKey(input, devices("session1"), 48000, true);
    localStorage.setItem(old, "42");
    expect(readCalibration(key, old)).toEqual({ latencyMs: 42, adjustmentMs: 0 });
    const correction = { latencyMs: 42, adjustmentMs: -11 };
    expect(writeCalibration(key, correction)).toBe(true);
    expect(readCalibration(calibrationKey(input, devices("session2"), 48000))).toEqual(correction);
    expect(readCalibration(calibrationKey(input, devices("session2"), 44100))).toEqual({ latencyMs: null, adjustmentMs: 0 });
    writeCalibration(key, { latencyMs: null, adjustmentMs: 0 });
    expect(readCalibration(key, old)).toEqual({ latencyMs: null, adjustmentMs: 0 });
  });

  it("works without a measured delay and discards invalid stored values", () => {
    writeCalibration("device", { latencyMs: null, adjustmentMs: 30 });
    expect(readCalibration("device")).toEqual({ latencyMs: null, adjustmentMs: 30 });
    localStorage.setItem("device", '{"latencyMs":-1,"adjustmentMs":900}');
    expect(readCalibration("device")).toEqual({ latencyMs: null, adjustmentMs: 0 });
    localStorage.setItem("mimicopy.countIn", "bad");
    expect(readCountIn()).toEqual({ enabled: true, beats: 4 });
    localStorage.setItem("mimicopy.countIn", '{"enabled":false,"beats":8}');
    expect(readCountIn()).toEqual({ enabled: false, beats: 8 });
  });
});
