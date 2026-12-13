# KomaRig Studio V2 — Báo cáo Kiến trúc, Đối chiếu & Bản thiết kế cho Đợt Nâng cấp Tiếp theo

> **Mục đích tài liệu:** Cho phép **bạn** hoặc **bất kỳ AI / lập trình viên nào khác** chỉ cần đọc file này là có thể **hình dung ngay giao diện thực tế**, hiểu rõ **luồng dữ liệu + công thức mesh**, biết **những gì đã nâng cấp so với bản gốc**, và **bắt tay thiết kế / code ngay đợt V3** mà không cần mò lại hàng nghìn dòng code.

- **Thư mục dự án:** `D:\gemini\komarig`
- **Nền tảng:** React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + WebGL 2D Mesh (`100% chạy local trên GPU/CPU máy`)
- **Bản gốc:** KomaRig v1.0.0 (MIT, `haskaomni/koma-rig`)
- **Mốc Git hiện tại:** nhánh `master` — baseline commit `6d2f106` (76 file)
- **Trạng thái build:** `npm run typecheck` PASS · `npm run build` PASS (`449ms`)

---

## 1. Hình dung Giao diện: Bản gốc vs. Bản V2

### Bản gốc (chỉ có 1 chế độ Studio)
```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Header: KomaRig | [AutoIdle][Drag][Blink][Breath][Physics][Mesh] | Export│
├──────────────┬────────────────────────────────────────┬──────────────────┤
│ Parts Layer  │                                        │ ParamSidebar     │
│ Rail (268px) │         Live2DStage (WebGL)            │ (17 sliders cố   │
│              │     (bị ép ngang giữa 2 cột)           │  định, luôn mở)  │
│              │  [Floating Dock: Expression / Motion]  │                  │
└──────────────┴────────────────────────────────────────┴──────────────────┘
```

### Bản V2 — Tab `Timeline` (Mặc định: `Portrait Right`, kéo giãn được 2 trục)
*(Tab `Studio` vẫn giữ nguyên 100% như bản gốc để không mất trải nghiệm cũ)*
```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Header: ... | [ Studio | ● Timeline ] | FPS | Lang | History | Export    │
├───────────────────────────────────────────║──────────────────────────────┤
│ ┌──────────────────┬────────────────────┐ ║                              │
│ │ TimelineSidebar  │ ParamSidebar       │ ║                              │
│ │ [Presets|Pins|   │ [All|Face|Physics] │ ║                              │
│ │  Parts]   60 FPS │ [● Pop! 0.6–1.0s]  │ ║    Live2DStage (WebGL GPU)   │
│ │ ──────────────── │ ▸ Head Angle       │ ║   Chiếm trọn 100% chiều cao│
│ │ [Pop!] [Pop×2]   │ ▸ Eyes & Mouth     │ ║   dọc — tối ưu cho nhân vật│
│ │ [Hip Sway][Zoom] │ ▸ Ngũ quan nâng cao│ ║   khung dọc (2:3, 9:16).     │
│ │ [Blink] [Wink L] │   (Link BrowL/R)   │ ║                              │
│ │ [Sway]  [Nod]    │ ▸ Hông & Thân dưới │ ║   - Kéo thả Custom Rig Pins│
│ │ ──────────────── │ ▸ Body & Physics   │ ║     trực tiếp trên nhân vật  │
│ │ [Physics][Ultra2×│ ▸ Camera Track     │ ║   - Ultra Mesh 2× (28×32)    │
│ │ [Snap][AutoClip] │ (⋮⋮ kéo vào track, │ ║   - 0% nháy khi chọn clip    │
│ │ [Nền][Reset Cam] │  dbl-click reset,  │ ║                              │
│ └──────────────────┴────────────────────┘ ║                              │
│ ═══════════════ Thanh kéo chiều cao ═════ ║ ◄─ Thanh kéo ranh giới dọc   │
│ [⏮][▶][🔁][0.60/3s][+Clip][Pop!][🎵][Auto]║    (lưu % vào localStorage)  │
│ [1× 2× 4×] [◧ ◨ ⫼] [↶ ↷] [● Rec ▾] [⤢][?] ║                              │
│ ── Clip Bar (h-9 cố định, không nhảy) ──  ║                              │
│ [Pop!][Peak|Ramp|Bounce|Hold][0.6→1.0][+P]║                              │
│ Tracks   │ 0s    0.5s    1s    1.5s   2s  ║                              │
│ 🎵 Audio │ ▂▄█▆▃▁▂▆█▄▂▁▁▃▇█▅▂▁ (Waveform) ║                              │
│ Head&Body│   [═══ Head Sway (4) ═══]      ║                              │
│ Mouth/Pop│       [═Pop!(6)═]              ║                              │
│ Eyes&Face│               [Blink]          ║                              │
│ + Track  │  (+ thả ⋮⋮ để tạo Track mới)   ║                              │
└───────────────────────────────────────────╨──────────────────────────────┘
```
- Hỗ trợ chuyển nhanh 3 bố cục: **`Portrait Right`** (trên), **`Portrait Left`** (đảo ngược Preview sang trái), và **`Classic`** (3 cột truyền thống).
- Toàn bộ chú thích rườm rà đã lược bỏ, chuyển thành **Tooltip trễ 600ms** (`Tip.tsx`) và nút **`?`** cho bảng phím tắt.

---

## 2. Luồng dữ liệu & Kiến trúc hiệu suất 60–165fps

```mermaid
flowchart LR
  UI["ParamSidebar (33 sliders)\n+ TimelinePanel (Clips/Tracks)\n+ AudioTrack (Web Audio)"]
  State["App.tsx\n- timelineProject (Undo 40)\n- sidebarParams (Clip / BasePose)\n- timelineLayout & Splitters"]
  Engine["timelineEngine.ts\n- evaluateTimeline() (0 GC)\n- evaluateTimelineVisibility()"]
  Ref["Mutable Refs\n- timelineParamsRef\n- timelineVisibilityRef\n- playheadBarRef (DOM)"]
  Stage["Live2DStage.tsx\n- 60-165fps WebGL rAF\n- Snappy Timeline damping\n- Camera + Shake"]
  GPU["live2dRenderer.ts\n- WebGL high-performance\n- 3×3 Bezier Head Warp\n- Hip Sway + Gaussian Pins\n- Ultra Mesh 2× (36×36 max)"]
  Export["stageRecorder.ts\n- MP4/WebM 60fps + Audio\n- WebM Alpha (VP9)\n- PNG Sequence ZIP (dt=1/60)"]

  UI <--> State
  State --> Engine
  Engine -->|"ghi trực tiếp vào object ref\n(0 React re-render/frame)"| Ref
  Ref --> Stage
  Stage --> GPU
  GPU --> Export
```

**Điểm mấu chốt giúp mượt như bản gốc:**
1. `<Live2DStage>` dùng cùng 1 vị trí cây React (đổi trái/phải bằng CSS `order`) → **không bao giờ unmount WebGL** khi đổi tab hay đổi layout.
2. Khi Timeline phát, vòng `requestAnimationFrame` ghi thẳng vào `timelineParamsRef.current` và dịch kim đỏ bằng `playheadBarRef.current.style.left` → **0 React re-render ở 60fps** (chỉ đồng bộ số giây hiển thị ~20fps).
3. Kéo clip và kéo thanh chia màn hình đều gộp theo `requestAnimationFrame`.

---

## 3. Pipeline Biến dạng Mesh trong `live2dRenderer.ts` (Cho AI hiểu ngay cách mở rộng)

Trong `computePartDeformation()` (`src/engine/live2dRenderer.ts`, ~dòng 720–1060), mỗi đỉnh lưới `(ux, uy)` đi qua đúng 7 bước tuần tự:

| Bước | Thành phần xử lý | Tham số điều khiển | Ghi chú kỹ thuật |
| :---: | :--- | :--- | :--- |
| **1** | **Biến dạng Ngũ quan cục bộ** | `eyeLOpen/R`, `eyeWide`, `eyeSmile`, `eyeBallX/Y`, `pupilScale`, `browY/L/R`, `browAngle`, `mouthOpenY`, `mouthForm`, `mouthX`, `noseY` | Chạy trong hệ tọa độ đầu trước khi vào Warp Cage. Đồng tử được cắt bằng WebGL Clipping Mask theo alpha của `eye_l`/`eye_r`. |
| **2** | **Vật lý Con lắc (Spring-Damper)** | `physicsStrength`, `hairPhysics`, `wind` | Uốn bậc 2 (`bend = tLen²`) ghim chặt tại `part.pivot` cho tóc, mái, váy, tay. |
| **3** | **3×3 Quadratic Bezier Head Warp** | `angleX`, `angleY`, `angleZ` | Giữ toàn bộ đầu & ngũ quan chung 1 lồng phối cảnh 2.5D (kèm `depth` parallax), xoay đẳng hướng `rotateIsotropic`. |
| **4** | **Thở & Bust Physics** | `breath`, `bustPhysics` | Nâng nhẹ lồng ngực và nối cổ mềm (`neckInf`). |
| **5** | **Nghiêng Thân & Lắc Hông** | `bodyAngleX/Y/Z`, **`hipSwayX`**, **`hipTiltZ`**, `waistPivot` | Phần dưới (`part_body_lower`/`skirt_*`) ghim chân ở `y=0.98`, lắc hông quanh `waistPivot`; phần trên nghiêng đối trọng ngược pha nhẹ. |
| **5.5** | **Custom Rig Pins (Mới)** | `model.customPins[]` (`x, y, radius, dx, dy, rotDeg, partIds`) | Trường biến dạng **Gaussian RBF** `w = exp(-0.5 * d²/r²)` — gắn được vào bất kỳ vùng/layer nào. |
| **6** | **Click Bounce** | `phys.bounce` | Nhún đàn hồi toàn thân khi click sân khấu. |

---

## 4. Schema Dữ liệu Cốt lõi (Sẵn sàng cho AI khác đọc & mở rộng)

### 4.1 `RigParams` (33 tham số — `src/types/rig.ts`)
- **Gốc (17):** `angleX/Y/Z`, `eyeLOpen/R`, `eyeBallX/Y`, `browY`, `mouthOpenY`, `cheekBlush`, `bodyAngleX/Z`, `breath`, `physicsStrength`, `bustPhysics`, `hairPhysics`, `wind`.
- **Mới thêm (16 — tất cả mặc định `0` hoặc `1` cho `camZoom`):**
  - *Ngũ quan:* `browL`, `browR`, `browAngle` (`-1..1`), `eyeWide` (`0..1`), `eyeSmile` (`0..1`), `pupilScale` (`-0.35..0.35`), `mouthForm` (`-1..1`), `mouthX` (`-1..1`), `noseY` (`-1..1`).
  - *Thân & Hông:* `bodyAngleY` (`-10..10`), `hipSwayX` (`-10..10`), `hipTiltZ` (`-15..15`).
  - *Camera Track:* `camZoom` (`0.6..2.2`, mặc định `1`), `camPanX/Y` (`-0.4..0.4`), `camShake` (`0..1`).

### 4.2 `TimelineProject` (`src/engine/timelineEngine.ts`)
```ts
export type ClipCurve = 'peak' | 'ramp' | 'bounce' | 'hold';

export interface TimelineClip {
  id: string;
  label: string;
  color: string;
  startSec: number;
  endSec: number;
  curve: ClipCurve;
  params: Partial<RigParams>;           // 1 clip chỉnh đồng thời N thanh trượt
  visibility?: Record<string, boolean>; // Đã hỗ trợ ở engine, chưa có UI tạo
}

export interface TimelineTrack {
  id: string;
  name: string;
  muted: boolean;
  clips: TimelineClip[];
}
```
**Quy tắc trộn nhiều Track chồng nhau (`evaluateTimeline`):**
- `add` (góc xoay, dịch chuyển, `camZoom/Pan`): cộng dồn có clamp.
- `max` (`mouthOpenY`, `cheekBlush`, `eyeSmile`, `eyeWide`, `wind`, `camShake`): lấy giá trị lớn nhất.
- `min` (`eyeLOpen`, `eyeROpen`): lấy giá trị nhỏ nhất (để Blink luôn hoạt động kể cả khi track khác đang mở mắt).
- `set` (`physicsStrength`, `bustPhysics`, `hairPhysics`): ghi đè có trọng số.

### 4.3 `CustomRigPin` (`src/types/rig.ts`)
```ts
export interface CustomRigPin {
  id: string;
  name: string;
  x: number; y: number;        // Tâm pin [0..1]
  radius: number;              // Bán kính ảnh hưởng [0.04..0.35]
  partIds: string[];           // [] = toàn bộ layer; [id...] = chỉ layer chỉ định
  dx: number; dy: number;      // Độ lệch [-0.15..0.15]
  rotDeg: number;              // Xoay cục bộ [-45..45]
}
```
*(Đã tự động lưu vào `rig.model.json` khi Export `.zip` trong `src/utils/rigArchive.ts`.)*

---

## 5. Bản đồ File đã thêm / sửa (Đối chiếu nhanh)

| File | Trạng thái | Quy mô | Vai trò cụ thể |
| :--- | :--- | :---: | :--- |
| `src/engine/timelineEngine.ts` | **Mới** | 452 dòng | Schema Timeline, `PARAM_META` (33 param), `evaluateTimeline()`, presets, Macro storage |
| `src/engine/audioTimeline.ts` | **Mới** | 155 dòng | Web Audio decoder, Waveform peaks, `detectAudioPeaks()` (Auto-Pop), `TimelineAudioPlayer` |
| `src/components/TimelinePanel.tsx` | **Mới** | 1.392 dòng | NLE Timeline: 2D drag giữa các track, nam châm + đường gióng, Waveform, Zoom `1×–4×`, Export menu, Clip bar `h-9` cố định |
| `src/components/TimelineSidebar.tsx` | **Mới** | 440 dòng | Cột công cụ Timeline (`Presets \| Pins \| Parts`), Macros, Ultra Mesh 2×, Snap, Auto-Clip, Stage toggles |
| `src/components/ui/Tip.tsx` | **Mới** | 69 dòng | Tooltip portal trễ ~600ms, không đổi layout |
| `src/types/rig.ts` | Sửa | 227 dòng | Thêm 16 param, `CustomRigPin`, `waistPivot`, `ultraMesh` |
| `src/engine/presets.ts` | Sửa | 223 dòng | Giá trị mặc định cho 16 param mới |
| `src/engine/live2dRenderer.ts` | Sửa | 1.216 dòng | Ngũ quan nâng cao, Hip Sway, Gaussian Rig Pins, Ultra Mesh 2×, visibility, GPU high-perf |
| `src/components/Live2DStage.tsx` | Sửa | 926 dòng | Nội suy 33 param, Camera Track + Shake, overlay kéo thả Custom Rig Pins, `exportPngSequence()` |
| `src/components/ParamSidebar.tsx` | Sửa lớn | 805 dòng | Accordion nhớ trạng thái, kéo `⋮⋮` vào timeline, nút `+`/`✓` bind clip, ô nhập số, dbl-click reset, `Shift` kéo mịn, Link `BrowL/R` |
| `src/utils/stageRecorder.ts` | Sửa | 586 dòng | WebM Alpha (VP9), ghép Audio track, 60fps 18Mbps, `exportPngSequenceZip()` |
| `src/utils/rigArchive.ts` | Sửa | 524 dòng | Lưu kèm `customPins` vào `rig.model.json` |
| `src/App.tsx` | Sửa lớn | 3.102 dòng | Tab `Studio \| Timeline`, Portrait Split kéo giãn 2 chiều, phím tắt, Undo/Redo 40 bước, Audio, Macros, Rig Pins |

### Dữ liệu nhân vật đã xử lý đi kèm (ngoài repo)
- `D:\gemini\character_12layers\png_layers_autorig\`: 17 layer PNG chuẩn auto-rig (`face`, `eye_L/R`, `brow_L/R`, `nose`, `blush_L/R`, `mouth_closed`, `mouth`, `mouth_open`, `body`, `body_lower` có cạp váy bù liền mạch ~40px, `hair_front/back/side`, `arm_L`).
- `D:\gemini\character_12layers\character_komarig_v2_fixed.zip`: gói KomaRig 17 parts đã đóng gói lại sẵn miệng Pop + thân 2 nửa.

---

## 6. Điểm yếu / Giới hạn hiện tại (Để AI khác nắm rõ trước khi đề xuất V3)

1. **`App.tsx` quá dài (3.102 dòng):** Toàn bộ state của Timeline, Audio, Splitters, Rig Pins và Macros đang nằm chung trong `App.tsx` → cần tách thành custom hooks trước khi mở rộng lớn hơn.
2. **Clip hiện mới có 4 đường cong cố định (`Peak / Ramp / Bounce / Hold`):** chưa có **Graph Editor / Multi-Keyframe Bezier** bên trong clip hoặc trên từng tham số.
3. **Custom Rig Pin chưa animate được trên Timeline:** hiện Pin mới chỉnh tĩnh (hoặc kéo trực tiếp) chứ chưa lưu vào `TimelineClip` để chạy theo thời gian.
4. **Layer Visibility mới có ở engine (`clip.visibility`):** chưa có nút/UI trong `TimelinePanel` để tạo clip ẩn/hiện layer.
5. **Camera Zoom khi Export:** `computeTightRecordingLayout()` trong `stageRecorder.ts` chỉ quét khung cắt 1 lần ở `t=0` → nếu Timeline có `camZoom > 1.3` hoặc `camPan` lớn, nhân vật có thể bị cắt mép lúc xuất.
6. **Bộ nhớ khi xuất PNG Sequence dài:** nén toàn bộ PNG trong RAM bằng `JSZip` → với clip >10s (600+ frame ở độ phân giải cao) có thể tốn nhiều RAM.
7. **Nhận diện layer thân dưới cho Hip Sway:** đang khớp theo `id === 'part_body_lower'`, `role === 'skirt_*'`, hoặc tên chứa `"váy"` / `"lower"` — nên cho phép gán `rigGroup` tường minh trong `PartsLayerRail`.
8. **Chưa kiểm thử bằng mắt (chỉ mới pass `tsc` + `vite build`):** cần chạy thực tế các tính năng trước khi code V3.

---

## 7. Lộ trình Đề xuất cho Đợt Nâng cấp V3 (Sẵn sàng giao cho AI khác triển khai)

### Nhóm A — Nền tảng & Chất lượng (Nên làm đầu tiên)
1. **Tách `App.tsx` thành các hook độc lập:** `useTimelineState.ts`, `useWorkspaceLayout.ts`, `useRigPins.ts`, `useTimelineAudio.ts` để giảm `App.tsx` xuống <1.500 dòng.
2. **Cho phép Animate Custom Rig Pins trên Timeline:** thêm `pinOffsets?: Record<string, { dx?: number; dy?: number; rotDeg?: number }>` vào `TimelineClip` + hiện chọn `partIds` trong tab `Pins`.
3. **UI cho Layer Visibility Clip:** thêm nút `+ Vis` trên Timeline để bật/tắt `mouth_small_o`, phụ kiện, tay theo khoảng thời gian.
4. **Sửa vùng crop khi xuất Camera Track:** cho tùy chọn *"Giữ nguyên khung nhìn Camera hiện tại (Full Stage)"* bên cạnh *"Auto-crop nhân vật"* trong `stageRecorder.ts`.

### Nhóm B — Nâng cấp NLE & Chuyển động chuyên sâu
5. **Custom Bezier / Graph Editor:** chỉnh tay 2 điểm điều khiển Bezier `(x1, y1, x2, y2)` cho từng clip.
6. **Multi-select Clip, Split tại Playhead (`S`), và Group Move:** chọn nhiều clip cùng lúc để dời cả đoạn animation theo nhạc.
7. **Auto Lip-Sync theo Phoneme (3 trạng thái miệng):** phân tích tần số/biên độ âm thanh để chuyển mượt `mouth_closed` ↔ `mouth_small_o` ↔ `mouth_open`.
8. **Project Bundle `.komaproj.zip`:** lưu trọn 1 file gồm *Model + Timeline + Audio + Custom Pins* để mở lại làm tiếp bất cứ lúc nào.

### Nhóm C — Phần cứng & Xuất chuyên nghiệp
9. **Export độ phân giải tùy chọn (1080p / 2K / 4K) & GIF/APNG.**
10. **Physics lò xo riêng cho từng Custom Rig Pin** (tự rung theo quán tính khi thân di chuyển).

---

## 8. Lệnh Git hữu ích cho đợt sau
```bash
# Xem toàn bộ thay đổi kể từ mốc V2 (6d2f106)
git diff 6d2f106 --stat

# Tạo nhánh mới trước khi bắt đầu làm V3 (giữ master luôn sạch)
git checkout -b feat/v3-deep-rigging
KomaRig – quy tắc cho agent (đọc mỗi lượt, giữ ngắn)
Dự án: KomaRig Studio V2 (React 19 + TypeScript + Vite + Tailwind 4, renderer WebGL 2D tự viết, chạy 100% cục bộ).
Bản đồ chi tiết: đọc `UPGRADE_REPORT.md` (mục 1–5 và mục 11) trước khi sửa code.
Quy trình
Mỗi cuộc chat chỉ làm MỘT việc được giao. Không tự thêm tính năng ngoài yêu cầu.
Làm trên nhánh git riêng (vd. `feat/v2.1`). Không commit khi chưa được người dùng đồng ý.
Trước khi sửa: đưa kế hoạch ngắn (file nào, sửa gì) cho người dùng duyệt.
Sau khi sửa: chạy `npm run typecheck` và `npm run build`; báo kết quả. Báo cáo tối đa 10 dòng.
Nhắc người dùng thử bằng mắt trên giao diện (tsc + build chưa chứng minh hình ảnh đúng).
Không để nhiều agent cùng sửa một file. `App.tsx` và `TimelinePanel.tsx` chỉ do một agent sửa tại một thời điểm.
Giữ tương thích dữ liệu V2 (`rig.model.json`, timeline, Custom Pins). Không đổi schema khi chưa được yêu cầu.
KHÔNG đọc / KHÔNG mở
`node_modules/`, `dist/`, `.git/`: file sinh tự động.
`.env`: có thể chứa API key. Không mở, không in nội dung.
`package-lock.json`: file sinh tự động, chỉ mở khi cần xem phiên bản thư viện.
`docs/` (ảnh minh họa), `public/` (ảnh mẫu): không cần đọc để sửa code.
`src/i18n/translations.ts`: chỉ chứa chuỗi dịch, chỉ mở khi sửa chuỗi.
`src/App.tsx` (~3.100 dòng): dùng grep và đọc theo đoạn, không đọc cả file.
KHÔNG cần làm (đã kiểm chứng là không phải lỗi, hoặc quá lớn so với mục tiêu)
KHÔNG viết lại vật lý lò xo (`physics.ts`): đã dùng semi-implicit Euler và kẹp dt ≤ 0.04, ổn định.
KHÔNG đổi mặt nạ đồng tử sang Stencil/FBO: hiện đã dùng mask texture + smoothstep (mép mềm).
KHÔNG chuyển biến dạng lưới lên GPU, KHÔNG đổi sang premultiplied alpha, KHÔNG thêm WebCodecs/Mediabunny,
KHÔNG đổi sang Zustand khi chưa có yêu cầu riêng và chưa có test hình ảnh.
KHÔNG thêm IK, hệ xương, state machine, node-graph, hay đổi framework.
KHÔNG tách `App.tsx` thành nhiều file trừ khi được giao đúng việc đó.
KHÔNG đưa AI nặng vào lip-sync (không ONNX/wav2vec2/Wav2Lip).
```
