import { clampTakeDb } from "./volume";
import type { Take } from "./take";

// Separate metadata so nudging a take by 1 ms never rewrites its audio.
function access<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => () => T) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open("mimicopy-recordings", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("takes");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const transaction = db.transaction("takes", mode);
        const result = run(transaction.objectStore("takes"));
        transaction.oncomplete = () => resolve(result());
        transaction.onabort = () => reject(transaction.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function loadTake(id: string) {
  return access<Take | null>("readonly", store => {
    const audio = store.get([id, "audio"]);
    const info = store.get([id, "info"]);
    return () => audio.result && info.result ? { ...info.result, volumeDb: clampTakeDb(info.result.volumeDb), samples: audio.result } : null;
  });
}

export function saveTake(id: string, take: Take | null, metadataOnly = false) {
  return access("readwrite", store => {
    if (take) {
      const { samples, ...info } = take;
      store.put(info, [id, "info"]);
      if (!metadataOnly) store.put(samples, [id, "audio"]);
    } else {
      store.delete([id, "info"]);
      store.delete([id, "audio"]);
    }
    return () => undefined;
  });
}

export function calibrationKey(track: MediaStreamTrack, devices: MediaDeviceInfo[], sampleRate: number, legacy = false) {
  const output = devices.find(device => device.kind === "audiooutput" && device.deviceId === "default");
  // groupId can change between browser sessions even for the same hardware.
  return JSON.stringify(["mimicopy.latency", track.getSettings().deviceId, track.label,
    legacy ? output?.groupId : null, output?.label, sampleRate]);
}

export type Calibration = { latencyMs: number | null; adjustmentMs: number };

export function readCalibration(key: string, legacyKey?: string): Calibration {
  try {
    const raw = localStorage.getItem(key) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
    if (raw !== null) {
      const data: unknown = JSON.parse(raw);
      // Earlier releases saved only the measured delay as a number.
      const measured = data && typeof data === "object" && "latencyMs" in data ? data.latencyMs : data;
      const manual = data && typeof data === "object" && "adjustmentMs" in data ? data.adjustmentMs : 0;
      return {
        latencyMs: typeof measured === "number" && Number.isInteger(measured) && measured >= 0 && measured <= 500 ? measured : null,
        adjustmentMs: typeof manual === "number" && Number.isInteger(manual) && Math.abs(manual) <= 500 ? manual : 0
      };
    }
  } catch { /* Private browsing or a damaged preference. */ }
  return { latencyMs: null, adjustmentMs: 0 };
}

export function writeCalibration(key: string, calibration: Calibration) {
  try {
    localStorage.setItem(key, JSON.stringify(calibration));
    return true;
  } catch {
    return false;
  }
}

export function readCountIn() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("mimicopy.countIn") ?? "null");
    if (saved && typeof saved === "object" && "enabled" in saved && typeof saved.enabled === "boolean" &&
        "beats" in saved && (saved.beats === 2 || saved.beats === 4 || saved.beats === 8)) {
      return { enabled: saved.enabled, beats: Number(saved.beats) };
    }
  } catch { /* Use the default four beats. */ }
  return { enabled: true, beats: 4 };
}
