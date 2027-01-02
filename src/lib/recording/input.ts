import captureUrl from "./capture.worklet.ts?worker&url";
import type { AudioSessionNavigator } from "../audioSession";

export type Block = { frame: number; samples: Float32Array };
const modules = new WeakMap<AudioContext, Promise<void>>();

export async function connectInput(context: AudioContext, deviceId: string, signal: AbortSignal,
  receive: (block: Block) => void, interrupted: () => void) {
  if (!navigator.mediaDevices?.getUserMedia || !context.audioWorklet) {
    throw new Error("録音には HTTPS または localhost とマイク対応のブラウザが必要です。");
  }
  const session = (navigator as AudioSessionNavigator).audioSession;
  const previous = session?.type;
  if (session) session.type = "play-and-record";
  signal.addEventListener("abort", () => {
    if (session && previous) session.type = previous;
  }, { once: true });
  const resume = context.resume();
  let module = modules.get(context);
  if (!module) {
    module = context.audioWorklet.addModule(captureUrl);
    modules.set(context, module);
    void module.catch(() => modules.delete(context));
  }
  const request = navigator.mediaDevices.getUserMedia({ audio: {
    ...(deviceId && { deviceId: { exact: deviceId } }),
    channelCount: 1, echoCancellation: false, autoGainControl: false, noiseSuppression: false
  }}).then(stream => {
    const stop = () => stream.getTracks().forEach(track => track.stop());
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    return stream;
  });
  const [stream] = await Promise.all([request, resume, module]);
  signal.throwIfAborted();
  const track = stream.getAudioTracks()[0];
  track.addEventListener("ended", interrupted, { signal });
  const source = context.createMediaStreamSource(stream);
  // The processor leaves its output silent. Connecting it to the render graph
  // keeps capture running even on engines that prune disconnected sinks.
  const sink = new AudioWorkletNode(context, "mimicopy-capture", {
    numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit"
  });
  sink.onprocessorerror = interrupted;
  sink.port.onmessage = (event: MessageEvent<Block>) => receive(event.data);
  source.connect(sink).connect(context.destination);
  signal.addEventListener("abort", () => {
    source.disconnect();
    sink.disconnect();
    sink.port.postMessage("stop");
    sink.port.close();
    sink.onprocessorerror = null;
    sink.port.onmessage = null;
  }, { once: true });
  return track;
}

export function inputFailure(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "ブラウザとOSの設定でマイクの使用を許可してください。";
    if (error.name === "NotFoundError" || error.name === "OverconstrainedError") return "入力デバイスが見つかりません。接続を確認してください。";
    return "マイクを開始できません。入力デバイスとブラウザの設定を確認してください。";
  }
  return error instanceof Error ? error.message : "音声入力に失敗しました。";
}
