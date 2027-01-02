# Mimicopy

耳コピしやすい簡易DAW風Webアプリです。MP3アップロード、YouTube
URLからのmp3変換、任意の1ステムと残りの全ステムの音源分離、
同期ミキサー、波形表示、YouTube風ショートカット、任意時刻マーカーに
対応しています。

## トリミング

波形の右上で「トリミング」を開き、左右のハンドルをドラッグして残す範囲を決めます。
時刻の入力や「現在位置を開始に」「現在位置を終了に」でも調整できます。
ハンドルにフォーカスすると、左右キーで0.1秒、Shiftと左右キーで1秒ずつ動かせます。

「適用」を押すと選択した範囲の先頭が0:00になります。設定は曲ごとにこのブラウザに保存されます。
元の音源とダウンロード内容は変わりません。「トリミング済み」→「元に戻す」→「適用」で、
範囲外に隠れたマーカーも含めて元の表示に戻せます。

## Requirements

For Docker-based development and production:

- Docker with Docker Compose
- Intel GPU exposed at `/dev/dri` for stem separation

For local development without Docker:

- Node.js 24.18.0
- pnpm 11+
- `ffmpeg` in `PATH` for YouTube-to-mp3 conversion
- Python 3.11 with development headers, Git, and a C compiler for Beat This! beat/downbeat analysis

If `ffmpeg` is installed in a custom location for development, start the server
with `FFMPEG_PATH=/path/to/ffmpeg pnpm dev`.

Install the pinned CPU inference dependencies in a virtual environment:

```sh
python3.11 -m venv /tmp/mimicopy-beat-this
/tmp/mimicopy-beat-this/bin/pip install -r requirements-beat-this.txt
MIMICOPY_BEAT_PYTHON=/tmp/mimicopy-beat-this/bin/python pnpm dev
```

[Beat This!](https://github.com/CPJKU/beat_this) uses the `final0` checkpoint
and DBN postprocessing (`dbn=True`), with the upstream 3/4 and 4/4 meter
candidates. madmom is used only for DBN decoding; its old RNN is not used.
`beatsPerBar` records observed complete measures and is empty when no complete measure was detected.
`MIMICOPY_BEATS_PER_BAR` and `MIMICOPY_MADMOM_PYTHON` are no longer used.

CPU inference uses two threads by default; override with `MIMICOPY_BEAT_THREADS`.
`MIMICOPY_BEAT_ANALYSIS_TIMEOUT_MS` controls the five-minute job timeout.
For local installs, the first analysis downloads the approximately 78 MB model
to the PyTorch cache (`TORCH_HOME`). Docker downloads it at build time so
analysis also works without network access and as a non-root user.

## Development

The preferred development environment is the Docker container. It includes
Node.js, pnpm, ffmpeg, Python, and Beat This!, so the host only needs Docker.

```sh
MIMICOPY_UID=$(id -u) \
MIMICOPY_GID=$(id -g) \
MIMICOPY_RENDER_GID=$(stat -c '%g' /dev/dri/renderD128) \
docker compose --profile dev up --build mimicopy-dev
```

Open `http://127.0.0.1:8080/`.

If another dev server is already using the default ports, run the container on
alternate host ports:

```sh
MIMICOPY_UID=$(id -u) \
MIMICOPY_GID=$(id -g) \
MIMICOPY_RENDER_GID=$(stat -c '%g' /dev/dri/renderD128) \
MIMICOPY_DEV_CLIENT_PORT=8090 \
MIMICOPY_DEV_API_PORT=5184 \
docker compose --profile dev up --build mimicopy-dev
```

Then open `http://127.0.0.1:8090/`.

For local development without Docker:

```sh
pnpm install
pnpm dev
```

Open the client URL printed by Vite.

## Recording a practice take

In the track editor open **録音** and choose **マイクをオン**. Microphone access
requires HTTPS or localhost (including the loopback address) and browser
permission. Choose an input under **設定** and check the peak meter. The input is mono and
is never monitored through the speakers. Use headphones to prevent backing
audio from leaking into the microphone.

1. Optionally open **設定** and choose **遅延を測定**. Start at low volume
   with the speaker or earphone near the microphone, or use a physical
   loopback. Five short sweeps estimate the round trip. At least four must
   agree within 5 ms of the median. A failed measurement keeps the previous
   setting. Recalibrate after changing output or audio hardware, since the
   browser may not identify the output. The measured delay and manual offset
   are stored in localStorage for the same input, output label and sample rate.
   Remeasuring resets the manual offset for future takes.
2. Pause at the desired position, switch the count-in on or off and press
   **録音開始**. The default is four beats. **設定** lets you select 2, 4 or 8
   beats and override the detected tempo (fallback 120 BPM). The switch and
   beat count are remembered in this browser. The count follows playback speed. Seeking, speed,
   key changes and auto-advance are suspended while capturing.
3. **録音停止**, Space or the end of the track finishes the take and returns
   to its start. With the panel open, play at the recorded speed and key
   to hear the take alongside the backing. **録音の音量** adjusts playback
   from −40 to +40 dB and is saved per take. Click the dB value to restore
   unity gain. Loud peaks are softened on the take only. Under **設定**,
   adjust its placement in steps of 1 or 10 ms. This shifts the whole take and preserves performance timing.
   Close the panel to turn off the microphone and hear only the backing.
4. Each track keeps one take in this browser's IndexedDB. A completed retake
   replaces it. Clearing site data or deleting the track here removes it.
   **設定** → **WAV保存** exports the original mono 16-bit PCM without playback gain or timing changes.
   Recording audio is never uploaded. Long takes consume memory and browser
   storage. Export important takes before clearing data or changing devices.

## Library Folders

The library supports one level of folders. Use **新しいフォルダ** to create
one, then select tracks and choose **選択した曲を移動**, or use a track's
folder button. Choose **未分類** as the destination to remove a track from
its folder. Search applies to the current folder or collection.

Open a folder to rename or delete it. Deleting a folder keeps its tracks,
markers and separated audio and returns the tracks to **未分類**. New imports
start in **未分類**. Folder selection survives reloads and is restored when
returning from the track editor. On smaller screens, use the folder selector
above the list. Folder names can be saved with Enter or cancelled with Escape.

Existing SQLite libraries are migrated automatically without changing media
files. Folder memberships and names are stored in the same database.

### Track order

Choose **並べ替え** in a folder, **未分類**, or **すべての曲**. Drag a track
by its handle or use its up/down buttons, then choose **曲順を保存**. The buttons
also work with Tab and Enter/Space on keyboards and on small touch screens.
**キャンセル** discards the draft. Clear search before editing the full list.

The saved order is shared across library views; reordering one folder preserves
the relative order of tracks outside that folder. Renaming tracks or editing
markers no longer changes their order. New imports appear at the top. Existing
libraries retain their current order when the ordering column is first added.
If another tab changes the list or its order while editing, saving reports a
conflict; return to the list and start again with the latest tracks.

## Stem Separation

When importing a YouTube URL, choose either `音源分離なし` or one target:

- ベース
- ドラム
- その他
- ボーカル
- ギター
- ピアノ

The original MP3 is playable immediately. During separation the mixer shows
progress, estimated time remaining and the playable time from the start.
Choose `ギターを試聴` (or the selected instrument) to solo that part and use
the usual mixer and playback controls. If the cursor is beyond the available
audio, preview starts at the beginning. Playback waits for more audio at the
frontier and resumes as it arrives. Choose `原音に戻る` to access the entire
original again. Separated MP3 downloads become available on completion.

The separator appends only finalized samples to a temporary six-channel
PCM WAV in the shared media directory. The default four-second windows
overlap by one second, so the first window normally publishes three seconds.
The API streams byte ranges as they become available. The preview takes
about 32 MB per minute of processed audio, supports tracks up to two hours
and is removed when separation finishes or fails. Both the API and separator
need the preview changes. Older separators still produce the final mix.

All model loading, STFT/iSTFT, OpenVINO inference, and MP3 encoding live in the
isolated `services/stem-separator` Python container. The container uses the
official BS-RoFormer SW 6-stem FP16 ONNX model. A single inference reconstructs
the requested output and sums the other five model outputs into a second MP3.

The first container start downloads the approximately 353 MB model to
`storage/models` and compiles an OpenVINO cache under
`storage/openvino-cache`. Neither is committed to Git. Override the
quality/speed overlap when needed:

```sh
MIMICOPY_STEM_OVERLAP=0.1 docker compose up -d stem-separator mimicopy
```

`0.25` is the default used by the validated high-quality path.

### Model provenance

The ONNX repository is labeled MIT, but its model card also says the pretrained
weights were rehosted without a stated license or training provenance. Do not
treat the repository license label alone as clearance to redistribute or use
the weights commercially. Resolve the weight provenance before a public
product release:

- https://huggingface.co/elicwhite/bs-roformer-sw-6stem-onnx

## Beat And Click Track

Each imported MP3 or YouTube track is analyzed automatically in the background
using Beat This!. Once the grid is ready, toggle `Click` to play synthesized
clicks with accents on detected downbeats. Use the refresh button to reanalyze
the current track. Results are saved in SQLite and reloaded when reopening it.

Existing madmom results remain readable and keep their original `source`.
Refreshing replaces them with Beat This! results (`source: "beat-this"`,
`model: "final0"`, `postprocessor: "dbn"`); existing tracks are not silently reanalyzed on startup.

## Verification

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
python3 -m unittest discover -s scripts -p 'test_*.py'
pnpm e2e
```

### Real audio mixer regression

Use `$mimicopy-audio-regression` for the repeatable real-audio workflow. The
versioned [skill](.agents/skills/mimicopy-audio-regression/SKILL.md) links the
[coverage and iOS protocol](.agents/skills/mimicopy-audio-regression/references/protocol.md)
and [initial causes and repair investigation](.agents/skills/mimicopy-audio-regression/references/known-findings.md).

```sh
# One-time setup if the browser binaries are missing:
pnpm exec playwright install chromium webkit
# Verify the regression checker, then run a short real-audio smoke test:
pnpm audio:audit:selftest
pnpm audio:audit --quick
# Full sequential Chromium + WebKit matrix and MP3/keyboard/edge scenarios:
pnpm audio:audit
# Compare matching suites with earlier evidence:
pnpm audio:audit --baseline=/absolute/path/to/previous-run
# Re-evaluate recorded evidence without replaying audio:
pnpm audio:audit:check /absolute/path/to/run
```

The runner starts and closes isolated fixture servers and never opens the saved
library. It saves raw measurements, logs, `index.html`, `run-summary.json`, and
`gate-summary.json` under a new ignored `audio-audit.local/<timestamp>/` directory,
which survives normal E2E cleanup. Options include `--engine=chromium|webkit|all`,
`--port=8197`, and `--output=/absolute/path/to/empty-directory`.

Exit 0 means the captured scope passed; exit 1 means confirmed failures; exit 2
means incomplete or inconclusive checks, possibly alongside confirmed failures.
A known-failing baseline does not waive defects. Edge scenarios remain diagnostic
and require review. A smoke check or desktop WebKit run does not establish iOS
correctness. Native Simulator Safari, touch, and background-return instructions
are in the protocol. Full v2 coverage includes 852 main captures and 105
supplementary captures per environment, including ±6 semitone transposition.

The suite uses real media playback and source/final-mix signal measurements;
physical speakers and Bluetooth are not measured. If a fix changes the audio
graph (especially adding channel GainNodes), verify probe tap placement and
recalibrate before comparing results. Standalone server/calibration/report tools
accept `MIMICOPY_AUDIO_AUDIT_OUTPUT`; their manual-run default is
`audio-audit.local/manual`. Use unique iOS run IDs to retain earlier evidence.

### Synchronized mixer playback

Completed separated tracks use one streamed PCM16/48 kHz WAV containing three
stereo pairs: original, guitar and remainder. Web Audio splits the pairs and
applies independent channel gains. Mute and solo never seek or restart an
individual source. Native playback uses varispeed with pitch preservation
disabled; the shared Signalsmith Stretch worklet compensates the pitch and
applies the requested transposition. This avoids the measured WebKit/iOS
native pitch-preservation dropouts at slow speeds.

The processor adds 120 ms of latency. The displayed cursor, pause/resume
position and click-track timing account for that delay. Seeking, resuming and
changing speed prepare the native decoder and reset the processor behind a
closed output gate, then resume the latest playback intent. Preparation is
visible and cancellable; these operations can include a short silence. Mixer
buttons change only gains. The processor is bundled locally, with bounded
initialization/command waits and a visible error on failure.

Space, Enter and `K` toggle playback even when a mixer, speed button or link
has focus. Seek, rate and marker shortcuts also take priority over buttons.
Press `0` to return to the start of the current track while playing or paused.
Text fields retain normal typing; Shift+arrow waveform panning is unchanged.
Use Alt+Enter to activate a focused button directly (for example, delete a marker).

Enable **次の曲を自動再生** in the playback controls to open and play the next
track automatically after the current audio finishes. This preference defaults
to off and is saved in localStorage. The order is captured from the list used
to open the track (all tracks, a folder, unfiled tracks, or search results), so
later list edits cannot reorder the queue. Playback stops at the last track.
Reloading or returning through browser history does not automatically replay a
track. Direct track links have no queue; open a track from the library to start
a sequence.

`GET /api/tracks/:id/mixer` prepares and caches this derived media under
`storage/media/mixers`. Original files remain the waveform/download sources.
Generation is deduplicated, uses atomic output, and pads shorter stems to the
original duration. Deleting a track also removes its mixer cache. The cache
uses about 34.6 MB per minute (173 MB for five minutes), and playback streams at
about 4.6 Mbps; the browser does not retain three full decoded PCM buffers in
JavaScript. Synchronized mixing supports tracks up to two hours to stay within
RIFF WAV limits. The editor shows preparation or failure before enabling the
mixer, rather than falling back to unsynchronized sources.
There is no cache quota or automatic eviction of older source fingerprints;
track deletion removes all of that track's cached variants.

## Production Docker Hosting

Production runs as a public Node container plus an internal Python/OpenVINO
stem-separator container. Express serves `/api`, `/media`, and the Vite-built
`dist` assets from port `5174`; the Python API is reachable only on the Compose
network.

The production image includes:

- Node.js 24.18.0
- system `ffmpeg` at `/usr/bin/ffmpeg`
- Python 3.11 with `beat-this==1.1.0` and CPU-only PyTorch
- pinned inference dependencies and modern madmom DBN code from `requirements-beat-this.txt`
- the `final0` model cached under `/opt/beat-this/models`

Build and run locally:

```sh
docker compose build mimicopy stem-separator
MIMICOPY_UID=$(id -u) \
MIMICOPY_GID=$(id -g) \
MIMICOPY_RENDER_GID=$(stat -c '%g' /dev/dri/renderD128) \
docker compose up -d mimicopy stem-separator
```

By default, compose binds `127.0.0.1:5174` and stores app data in `./storage`.
Point Cloudflare Tunnel at `http://localhost:5174`.

To smoke-test Docker while the dev server is still running, use a different
host port and storage path:

```sh
mkdir -p /tmp/mimicopy-docker-smoke
MIMICOPY_UID=$(id -u) \
MIMICOPY_GID=$(id -g) \
MIMICOPY_RENDER_GID=$(stat -c '%g' /dev/dri/renderD128) \
MIMICOPY_HOST_PORT=5184 \
MIMICOPY_STORAGE_PATH=/tmp/mimicopy-docker-smoke \
docker compose up -d --build mimicopy stem-separator
curl http://127.0.0.1:5184/api/health
MIMICOPY_HOST_PORT=5184 MIMICOPY_STORAGE_PATH=/tmp/mimicopy-docker-smoke docker compose down
```

## Automatic Deployment

`.github/workflows/deploy.yml` verifies pull requests and main pushes. On a
push to `main`, it builds and publishes the Node and stem-separator images with
`main` and `sha-*` tags.

If these repository secrets are configured, the workflow also SSHes into the
server and pulls and restarts both Compose services:

- `MIMICOPY_DEPLOY_HOST`
- `MIMICOPY_DEPLOY_USER`
- `MIMICOPY_DEPLOY_SSH_KEY`
- `MIMICOPY_DEPLOY_PATH`
- `MIMICOPY_DEPLOY_PORT` (optional, defaults to `22`)

The server path should be a clean checkout of this repository with Docker
Compose installed. If the GHCR package is private, run `docker login ghcr.io`
on the server once with a token that can read packages.

## 開発者向けの操作分析

利用者の画面には集計結果を表示しません。`/api/usage` は送信専用で、読み取りAPIはありません。サーバーの SQLite を読める開発者が下記のコマンドを実行します。対象は当日を含む1〜30日（UTC）です。期間指定を省略すると7日分になります。

```sh
pnpm usage --days=7
pnpm --silent usage --days=30 --format=json
docker compose exec -T mimicopy node dist-server/usageReport.js --days=7 --format=html > /tmp/mimicopy-usage.html
```

開発用コンテナでは `docker compose --profile dev exec -T mimicopy-dev pnpm --silent usage --days=7` を使います。ローカルで保存先を変えた場合はアプリと同じ `MIMICOPY_STORAGE_DIR` を指定してください。HTMLは外部通信なしで閲覧できるスナップショットです。レポートは公開ディレクトリやViteの配信範囲外に保存してください。

- ボタンの操作回数と、専用ショートカットやジェスチャーの回数を分けて表示します。操作の成功やユーザー数を示す値ではありません。
- 連続操作は同じタブ内で30分以内に続いた2操作の合計です。ページ再読み込みで区切ります。例えば「5秒戻る → 5秒戻る」の頻度は区間ループの需要を調べる手がかりになります。画面幅別の集計はUIの切り替え幅（1024px）で分けます。
- 待ち時間は詳細画面の表示開始から波形データの準備完了までです。キャッシュ利用を含み、ミキサーや拍解析の完了は待ちません。再試行は別の1回です。完了前に離れた場合は成功にも失敗にも含めません。
- 固定の操作ID、直前の操作ID、入力種別、画面幅区分、所要ミリ秒（最大10分）だけを同一サーバーに送ります。曲名、曲ID、入力内容、URL、音声、ユーザーやセッションの識別子は含めません。標準で有効ですが、Do Not Track、Global Privacy Control、有効な既存の無効化設定（`mimicopy.usage=off`）を尊重します。通信失敗時の再送はせず、欠測があり得ます。
- `usage_daily` と `usage_steps` に日ごとの合計のみ保存します。起動時と書き込み時に30日分を超える行を削除します。リクエストは利用者側でも作成できるため、厳密な監査用途には使えません。
- 操作を追加するには `server/usageEvents.ts` にIDと表示名を登録し、対象のボタンに `data-event` を付けます。ショートカットやジェスチャーは操作が確定した時点で `recordUsage` を呼びます。
