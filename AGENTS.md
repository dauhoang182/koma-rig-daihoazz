# AGENTS.md — KomaRig Multi-Agent Guide (DeepSeek Cloud + Qwen4 Local)

## 1. Tech Stack & Environment
- **App**: **KomaRig** (`koma-rig`) — 2D puppet rigging, Live2D-style mesh/physics stage, paint/inpaint workspace, timeline animation & rig export studio.
- **Stack**: React 19 + TypeScript 7 + Vite 8 + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` + `ag-psd` + `jszip` + `@google/genai`, Express 5 (`server/`), Cloudflare Worker (`worker/`).
- **OS / Shell**: Windows PowerShell 5.1. Always use PowerShell syntax (`;`, `Select-String`, `Select-Object -First 40`), NEVER bash (`&&`, `head`, `sed`, `grep`).

## 2. Multi-Agent Handoff Protocol (Roo Code)
- **Orchestrator / Architect / Debug (DeepSeek Cloud)**:
  - Own architecture, cross-module debugging, and planning.
  - Break larger features into **small subtasks (1–3 files each)** before delegating to `Code` (Qwen4 Local).
  - Every subtask brief handed to `Code` MUST specify: (1) exact file path(s), (2) target symbol/function or line range, (3) exact expected behavior, and (4) out-of-scope boundaries.
  - **Concise Output (Save Output Tokens)**: Keep briefs (`<= 150` words) and final replies ultra-short (3–5 bullets max, no filler/pleasantries, never paste edited code back into chat). Always prefer `apply_diff` over rewriting whole files.
- **Code / Ask (Qwen4-35B-A3B Local — 64K Context, Vision-enabled)**:
  - Own scoped implementation, UI tweaks, i18n updates, helper functions, and UI screenshot inspection.
  - Stay strictly within the assigned subtask (1–3 files, minimal diff, no unrelated refactoring).
  - After editing, run `typecheck` and return a concise summary (files changed + check status) to `Orchestrator`.
  - **Escalation rule**: If a bug persists after 2 fix attempts or requires redesigning >3 coupled modules, stop and report the exact error/findings back to `Orchestrator` for `Debug`/`Architect` to handle.

## 3. Quick Repo Map (Go straight to the right file)
- `src/App.tsx` (6.4k lines): Main app shell, global state, `localStorage` persistence, workspace routing.
- `src/components/Live2DStage.tsx` (2.3k) + `src/engine/live2dRenderer.ts` (2.3k): 2D puppet canvas rendering, camera, landmarks, anime post-FX.
- `src/components/TimelinePanel.tsx` (4.3k) + `src/engine/timelineEngine.ts`: Keyframes, playback, curves, audio sync.
- `src/components/PaintWorkspace.tsx` (3.5k) + `src/engine/paintCanvasEngine.ts`: Brush, mask & inpaint canvas workspace.
- `src/components/ParamSidebar.tsx` (1.9k) + `src/components/DeepInspectorPanel.tsx` (1.8k): Rig parameters, physics sliders, inspector UI.
- `src/components/CreatorModal.tsx` (1.3k), `DeliverWorkspace.tsx`, `AnimeLabPanel.tsx`, `PartsLayerRail.tsx`, `XYJoystickPad.tsx`.
- `src/engine/`: `physics.ts`, `pinChainSolver.ts`, `idleChoreographer.ts`, `audioTimeline.ts`, `presets.ts`, `localDecomposer.ts`.
- `src/utils/`: `smartAutoRig.ts`, `layerClassifier.ts` (2.0k), `psdImporter.ts`, `psdExporter.ts` (PSD export + output directory handle), `liveSourceWatcher.ts` (has `writePsdFromModel` for overwriting original PSD), `exporter.ts`, `animatedExporter.ts`, `projectBundle.ts`, `videoToRig.ts`.
- `src/services/historyStorage.ts`: IndexedDB store `psd_handles` for persisting PSD file handles.
- `src/types/rig.ts`: Core shared TypeScript interfaces (check here before adding new state fields).
- `src/i18n/translations.ts`: Localization dictionary (keep all language keys in sync when adding UI labels).
- `server/index.ts`, `server/nanoBanana.ts` (2.1k), `worker/index.ts`: Express backend & Cloudflare Worker.

## 4. KomaRig Coding Conventions
- **Types**: Keep strict TypeScript passing (`npm run typecheck`). Reuse interfaces from `src/types/rig.ts`.
- **i18n**: Never hardcode new visible UI text if existing components use `t(...)`; add keys to `src/i18n/translations.ts`.
- **Backward Compatibility**: When adding persisted rig/viewer settings, always provide safe defaults so existing `localStorage` / saved rig bundles still load cleanly.
- **UI**: Use Tailwind CSS v4 utilities and `lucide-react` icons matching the existing dark studio theme.

## 5. Strict Context & Anti-Bottleneck Rules (MANDATORY)
1. **NEVER read or scan**: `node_modules/`, `dist/`, `package-lock.json`, `.env`, `docs/screenshots/`, or binary files (`*.mp4`, `*.psd`, `*.png`).
2. **NEVER read whole large files** (`App.tsx`, `TimelinePanel.tsx`, `PaintWorkspace.tsx`, `live2dRenderer.ts`, `Live2DStage.tsx`, `nanoBanana.ts`, `layerClassifier.ts`, `ParamSidebar.tsx`, `DeepInspectorPanel.tsx`, `CreatorModal.tsx`, `translations.ts`).
3. **Search first, read slices only**: Locate exact line numbers first (e.g. `Select-String -Path src\App.tsx -Pattern "mySymbol"`), then read **at most 120–150 lines** around the match.
4. **Cap command output**: Never dump full logs; pipe verbose output with `| Select-Object -First 40`.

## 6. Verification & Git Safety
- **MANDATORY after ANY frontend edit**: Always run BOTH `typecheck` AND `build` before reporting done — the user runs KomaRig via `Chay_KomaRig.bat` (`http://localhost:3001`, which serves the compiled `dist/` folder), so edits will NOT appear in the browser until `npm run build` completes!
  - `npm run typecheck 2>&1 | Select-Object -First 40`
  - `npm run build 2>&1 | Select-Object -First 40`
- **Anti-False-Pass & Adversarial Review**: Never swallow real logic errors with silent `try/catch` fallbacks or assume data shapes without reading the producer first (e.g., verify `psdImporter.ts` coordinate conventions before editing `psdExporter.ts`). Cross-IDE audits must inspect raw `git diff` (not just `HANDOFF.md`) for shared-state/ref/F5 edge cases.
- **PSD / File System Access API**: Test on Chromium (Firefox/Safari fallback to download).
- Work on dedicated git branches (e.g. `test/qwen4-local`) and keep diffs clean and reviewable.

## 7. Cross-IDE Handoff Protocol (Antigravity <-> VS Code Roo Code)
- **At session start**: Always read `HANDOFF.md` and run `git log -n 5 --oneline` first to pick up the latest context from the other IDE/agent.
- **At milestone end**: Update `HANDOFF.md` (keep it <= 80 lines: move finished tasks to *Completed*, update *To-Do*, *Decisions*, and *Shared Touchpoints* for smoke testing) and commit cleanly on the working branch.
- Never edit code concurrently from both Antigravity and VS Code at the same time.
