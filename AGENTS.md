# AGENTS.md — KomaRig Local Coding Guidelines (64K Context Optimized)

## Project Overview
- **KomaRig** (`koma-rig`): React + TypeScript + Vite 2D puppet rigging & animation studio, with Express backend (`server/`) and Cloudflare Worker (`worker/`).
- **Shell**: Windows PowerShell 5.1 (use PowerShell syntax, not bash `&&` / `head` / `sed`).

## Quick Repo Map (Go straight to the right file)
- `src/App.tsx` (6.4k lines): Main app shell, global state, workspace routing.
- `src/components/Live2DStage.tsx` (2.3k) + `src/engine/live2dRenderer.ts` (2.3k): 2D puppet canvas rendering, camera, landmarks, post-FX.
- `src/components/TimelinePanel.tsx` (4.3k) + `src/engine/timelineEngine.ts`: Keyframes, playback, curves, audio sync.
- `src/components/PaintWorkspace.tsx` (3.5k) + `src/engine/paintCanvasEngine.ts`: Brush/inpaint/mask canvas workspace.
- `src/components/ParamSidebar.tsx` (1.9k) + `src/components/DeepInspectorPanel.tsx` (1.8k): Rig parameters, physics, inspector UI.
- `src/engine/`: `physics.ts`, `pinChainSolver.ts`, `idleChoreographer.ts`, `audioTimeline.ts`, `presets.ts`.
- `src/utils/`: `smartAutoRig.ts`, `layerClassifier.ts` (2.0k), `psdImporter.ts`, `exporter.ts`, `animatedExporter.ts`, `projectBundle.ts`.
- `src/types/rig.ts`: Core TypeScript interfaces.
- `src/i18n/translations.ts`: Localization strings.
- `server/index.ts`, `server/nanoBanana.ts` (2.1k), `worker/index.ts`: Backend & Cloudflare Worker.

## Strict Context & Anti-Bottleneck Rules (MANDATORY)
1. **NEVER read or scan**: `node_modules/`, `dist/`, `package-lock.json`, `.env`, `docs/screenshots/`, or binary files (`*.mp4`, `*.psd`, `*.png`).
2. **NEVER read whole large files** (`App.tsx`, `TimelinePanel.tsx`, `PaintWorkspace.tsx`, `live2dRenderer.ts`, `Live2DStage.tsx`, `nanoBanana.ts`, `layerClassifier.ts`, `ParamSidebar.tsx`, `DeepInspectorPanel.tsx`, `CreatorModal.tsx`, `translations.ts`).
3. **Search first, read slices only**: Always locate exact line numbers first (e.g. `Select-String -Path src\App.tsx -Pattern "mySymbol"`), then read **at most 120–150 lines** around the match.
4. **Cap command output**: Never dump full logs. Pipe verbose output with `| Select-Object -First 40`.
5. **Small, focused diffs**: Touch **1–3 files per task** only. Do not refactor unrelated code.

## Verification
- After edits, verify with:
  - `npm run typecheck 2>&1 | Select-Object -First 40`
  - `npm run build 2>&1 | Select-Object -First 40`
- Keep changes clean on a dedicated git branch (`test/qwen4-local` or feature branch).
