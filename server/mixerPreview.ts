import type { Request, Response } from "express";
import { lstatSync } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { LibraryStore } from "./libraryStore.js";

// app/preview.py writes a PCM WAV with the final length in its header.
// Only the bytes physically present in the file have been separated.
const headerSize = 44;
const bytesPerFrame = 6 * 2;
const sampleRate = 44_100;

function previewPath(mediaDir: string, filename: string) {
  if (path.basename(filename) !== filename || !filename.endsWith(".mp3")) return null;
  return path.join(mediaDir, `.${filename}.preview.wav`);
}

export function previewSeconds(mediaDir: string, filename: string) {
  const file = previewPath(mediaDir, filename);
  if (!file) return 0;
  try {
    const metadata = lstatSync(file, { throwIfNoEntry: false });
    if (!metadata?.isFile()) return 0;
    return Math.max(0, Math.floor((metadata.size - headerSize) / bytesPerFrame)) / sampleRate;
  } catch {
    // Optional preview storage must not prevent loading the original.
    return 0;
  }
}

async function* readPreview(file: FileHandle, start: number, end: number, signal: AbortSignal,
  isRunning: () => boolean) {
  let position = start;
  while (position <= end) {
    signal.throwIfAborted();
    const chunk = Buffer.allocUnsafe(Math.min(end - position + 1, 128 * 1024));
    const { bytesRead } = await file.read(chunk, 0, chunk.length, position);
    if (bytesRead > 0) {
      position += bytesRead;
      yield chunk.subarray(0, bytesRead);
      continue;
    }
    // A temporary EOF is a buffering point, never silence or end-of-track.
    while (true) {
      const { size, nlink } = await file.stat();
      if (position < size) break;
      if (!nlink || !isRunning()) {
        throw new Error("Preview ended before the requested range was ready.");
      }
      await delay(250, undefined, { signal });
    }
  }
}

export async function serveMixerPreview(store: LibraryStore, trackId: string,
  request: Request, response: Response) {
  const separation = store.getSeparation(trackId);
  const filename = store.getSeparationMediaFilenames(trackId)?.mediaFilename;
  const source = filename && previewPath(store.mediaDir, filename);
  const file = source && separation?.previewSeconds
    ? await open(source, "r").catch(() => null) : null;
  if (!file) {
    response.status(404).json({ error: "Preview is unavailable." });
    return;
  }
  try {
    const header = Buffer.alloc(headerSize);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    const size = headerSize + header.readUInt32LE(40);
    if (bytesRead !== headerSize || header.toString("ascii", 0, 4) !== "RIFF" ||
        header.toString("ascii", 36, 40) !== "data" || header.readUInt16LE(22) !== 6 ||
        header.readUInt32LE(24) !== sampleRate || header.readUInt16LE(32) !== bytesPerFrame ||
        size <= headerSize || (size - headerSize) % bytesPerFrame !== 0) {
      response.status(500).json({ error: "Invalid preview audio." });
      return;
    }
    response.set({ "Accept-Ranges": "bytes", "Cache-Control": "no-store", "Content-Type": "audio/wav" });
    const ranges = request.range(size);
    if (ranges && (typeof ranges === "number" || ranges.type !== "bytes" || ranges.length !== 1)) {
      response.status(416).set("Content-Range", `bytes */${size}`).end();
      return;
    }
    const { start, end } = ranges?.[0] ?? { start: 0, end: size - 1 };
    if (ranges) response.status(206).set("Content-Range", `bytes ${start}-${end}/${size}`);
    response.set("Content-Length", String(end - start + 1));
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    if (response.destroyed) return;
    const controller = new AbortController();
    response.once("close", () => controller.abort());
    await pipeline(readPreview(file, start, end, controller.signal,
      () => store.getSeparation(trackId)?.status === "running"), response);
  } catch (error) {
    if (!response.destroyed && !response.headersSent) throw error;
    response.destroy();
  } finally {
    await file.close();
  }
}
