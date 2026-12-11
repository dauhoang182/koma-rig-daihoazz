# KomaRig: Báo cáo nâng cấp & Kế hoạch tiếp theo

- **Ngày lập:** 2026-12-11
- **Thư mục dự án:** `D:\gemini\komarig`
- **Bản gốc:** KomaRig v1.0.0 (MIT, `haskaomni/koma-rig`)
- **Phạm vi:** Timeline Workspace, bộ thông số Live2D mở rộng, Rig Pins, Audio, Camera, xuất video/PNG
- **Kiểm chứng:** `npm run typecheck` PASS, `npm run build` PASS (lần chạy cuối `449ms`)
- **Mốc Git (Baseline V2):** đã khởi tạo Git local tại `D:\gemini\komarig`, nhánh `master`, root commit **`6d2f106`** (76 file). Từ đợt nâng cấp sau có thể dùng `git diff 6d2f106 --stat` để đối chiếu từng dòng sửa.

---

## 1. Tóm tắt nhanh

| Hạng mục | Bản gốc | Sau nâng cấp |
| :--- | :--- | :--- |
| Chế độ làm việc | 1 màn hình Studio | Studio (giữ nguyên) + tab **Timeline** |
| Tạo animation | Preset chuyển động + biểu cảm có sẵn | Timeline nhiều track, clip kéo thả theo khoảng thời gian |
| Số thông số `RigParams` | 17 | 33 (thêm 16) |
| Thân nhân vật | 1 layer `body` | Hỗ trợ lắc hông (`HipX`/`HipZ`) cho thân tách 2 nửa |
| Điểm rig tùy biến | Landmark cố định | Thêm **Custom Rig Pin** (Gaussian) tự do |
| Âm thanh | Không | Nạp audio, waveform, Auto-Pop, ghép tiếng vào video |
| Camera | Zoom/pan thủ công | Thêm Camera Track (zoom/pan/shake) theo thời gian |
| Xuất | MP4/WebM 30fps, 6 Mbps | + 60fps 18 Mbps, WebM Alpha, PNG Sequence ZIP |
| Mật độ mesh | 14×16 (theo part) | Tùy chọn **Ultra 2×** (tối đa 36×36) |
| Hướng dẫn trên UI | Chữ hiển thị cố định | Tooltip hiện sau ~600ms |

---

## 2. Tính năng mới theo nhóm

### 2.1 Timeline Workspace (tab mới)
- **Action Clip** theo khoảng `[startSec → endSec]`, gom nhiều thông số trong 1 clip.
- 4 đường cong: `Peak`, `Ramp`, `Bounce`, `Hold`.
- Nhiều track chồng nhau, cách trộn theo loại tham số: cộng dồn (`add`), lấy lớn nhất (`max`), lấy nhỏ nhất (`min`), đặt (`set`).
- **Kéo thả kiểu edit video:**
  - Kéo clip trái/phải và lên/xuống giữa các track.
  - Co giãn 2 mép clip.
  - Nam châm căn thẳng hàng với mép clip khác và kim thời gian, kèm đường gióng.
  - Kéo tên thông số từ bảng bên phải thả vào clip, vào khoảng trống của track, hoặc vùng tạo track mới.
- Undo/Redo 40 bước, Duplicate, Delete, Capture (chụp trạng thái thanh trượt vào clip).
- Zoom timeline 1×/2×/4×, snap lưới 0.05s/0.1s, mute từng track, tổng thời lượng 0.5s–30s.
- Phím tắt: `Space`, `←/→`, `0/Home`, `Ctrl+Z/Y/D`, `Delete`.
- Auto-Clip: kéo thanh trượt khi chưa chọn clip sẽ tự tạo clip tại kim thời gian.
- Lưu tự động theo `model.id` trong `localStorage`; xuất/nạp `.json`.
- Thư viện clip nhanh: `Pop!`, `Pop ×2`, `Hip Sway`, `Zoom Pop`, `Blink`, `Wink L`, `Head Sway`, `Nod`, `Happy`, `Wind`; lưu **Macro** riêng.

### 2.2 Bố cục Workspace
- 3 chế độ: **Portrait Right** (mặc định), **Portrait Left**, **Classic**.
- Preview dọc chiếm trọn chiều cao; 2 thanh kéo ranh giới (trái–phải, trên–dưới); nút mở rộng Timeline; lưu vị trí vào `localStorage`.
- `Live2DStage` không bị unmount khi đổi tab hoặc layout, nên không mất WebGL context.
- Thanh Clip Inspector cố định chiều cao `h-9` để không làm preview nháy khi chọn clip.

### 2.3 Thông số Live2D mới (16 tham số)

| Nhóm | Tham số | Khoảng | Mặc định |
| :--- | :--- | :--- | :--- |
| Miệng | `mouthForm`, `mouthX` | -1..1 | 0 |
| Mắt | `eyeSmile`, `eyeWide` | 0..1 | 0 |
| Mắt | `pupilScale` | -0.35..0.35 | 0 |
| Mày | `browL`, `browR`, `browAngle` | -1..1 | 0 |
| Mũi | `noseY` | -1..1 | 0 |
| Thân | `bodyAngleY` | -10..10 | 0 |
| Hông | `hipSwayX` | -10..10 | 0 |
| Hông | `hipTiltZ` | -15..15 | 0 |
| Camera | `camZoom` | 0.6..2.2 | 1 |
| Camera | `camPanX`, `camPanY` | -0.4..0.4 | 0 |
| Camera | `camShake` | 0..1 | 0 |

Tất cả đọc bằng `?? giá trị mặc định`, nên model và preset cũ chạy như trước.

### 2.4 Rig sâu hơn
- **Lắc hông:** landmark mới `waistPivot` (mặc định `{x:0.48, y:0.80}`); phần thân dưới ghim chân ở `y≈0.98`, thân trên đối trọng. Tự nhận diện layer dưới qua `id`/`role`/tên (`part_body_lower`, `skirt_*`, tên chứa "váy"/"lower").
- **Custom Rig Pin:** vị trí, bán kính, danh sách part áp dụng, `dx/dy`, `rotDeg`; biến dạng theo Gaussian; đặt bằng click trên sân khấu, kéo để tạo dáng (giữ `Alt` để dời tâm); lưu trong `rig.model.json` (`customPins`).
- **Ngũ quan nâng cao:** gom trong accordion riêng, có nút Link cho cặp `BrowL/BrowR`.

### 2.5 Âm thanh & Camera
- Nạp `.mp3/.wav`, vẽ waveform, phát đồng bộ khi Play/Loop.
- **Auto-Pop:** phát hiện đỉnh âm (RMS 20ms, ngưỡng 0.48, khoảng cách tối thiểu 0.28s), tự rải clip Pop!.
- Khi quay video, âm thanh được ghép vào luồng ghi.
- Camera Track điều khiển bằng clip; shake dùng dao động sin theo thời gian.
- Layer Visibility ở mức engine (`clip.visibility`, `evaluateTimelineVisibility`).

### 2.6 Xuất file

| Chế độ | Chi tiết |
| :--- | :--- |
| Video | 60fps, 18 Mbps, kèm tiếng nếu có audio |
| WebM Alpha | Không vẽ nền, codec VP9 |
| PNG Sequence ZIP | Render từng frame `dt = 1/60s`, nền trong suốt, nén bằng `jszip` |

### 2.7 Hiệu suất & UI
- WebGL `powerPreference: 'high-performance'`; tái dùng buffer `blushQuad` (bỏ cấp phát mỗi frame).
- Tab Timeline dùng damping nhanh hơn để phản hồi sắc nét.
- Phát Timeline ghi vào `ref` (không `setState` mỗi frame), UI đồng bộ ~20fps.
- Kéo clip và kéo splitter gộp theo `requestAnimationFrame`.
- Tooltip portal `Tip` (600ms), accordion có nhớ trạng thái, thanh trượt: double-click reset, `Shift` kéo mịn, ô nhập số.

---

## 3. Bảng đối chiếu file

| File | Trạng thái | Quy mô | Nội dung chính |
| :--- | :--- | :---: | :--- |
| `src/engine/timelineEngine.ts` | **Mới** | 452 dòng | Kiểu dữ liệu, `PARAM_META`, `evaluateTimeline`, preset, macro, lưu trữ |
| `src/engine/audioTimeline.ts` | **Mới** | 155 dòng | Giải mã audio, waveform, phát hiện đỉnh, player |
| `src/components/TimelinePanel.tsx` | **Mới** | 1.392 dòng | Giao diện timeline, kéo thả, nam châm, xuất video/PNG |
| `src/components/TimelineSidebar.tsx` | **Mới** | 440 dòng | Presets, Pins, Parts, cài đặt sân khấu & Ultra 2× |
| `src/components/ui/Tip.tsx` | **Mới** | 69 dòng | Tooltip portal trễ ~600ms |
| `src/types/rig.ts` | Sửa | 227 dòng | Thêm 16 param, `CustomRigPin`, `waistPivot`, `ultraMesh` |
| `src/engine/presets.ts` | Sửa | 223 dòng | Mặc định `0`/`1` cho param mới |
| `src/engine/live2dRenderer.ts` | Sửa | 1.216 dòng | Ngũ quan, hông, Rig Pin Gaussian, Ultra Mesh 2×, visibility, GPU |
| `src/components/Live2DStage.tsx` | Sửa | 926 dòng | Nội suy param mới, camera track, overlay Pin, export PNG Sequence |
| `src/components/ParamSidebar.tsx` | Sửa (viết lại) | 805 dòng | Accordion, kéo thả `⋮⋮`, bind clip, ô nhập số, double-click reset |
| `src/utils/stageRecorder.ts` | Sửa | 586 dòng | WebM Alpha, ghép audio, 60fps 18Mbps, PNG Sequence ZIP |
| `src/utils/rigArchive.ts` | Sửa | 524 dòng | Lưu kèm `customPins` khi xuất `.zip` |
| `src/App.tsx` | Sửa lớn | 3.102 dòng | Tab Studio/Timeline, Portrait Split, phím tắt, audio, macro, Pin |

---

## 4. Việc nhân vật đã làm ngoài mã nguồn
- Bộ layer chuẩn auto-rig tại `D:\gemini\character_12layers\png_layers_autorig` (17 layer).
- Thêm 2 miệng phát âm **Pop**: `mouth_closed` (P) và `mouth_open` (O).
- Tách thân thành `body` (trên) và `body_lower` (váy xuống chân, có phần cạp bù ~40px).
- Đóng gói lại `character_komarig_v2_fixed.zip` (17 parts).

---

## 5. Hạn chế đã biết / cần xác nhận
1. **Chưa kiểm thử bằng mắt:** mọi kiểm chứng hiện chỉ gồm typecheck và build. Cần chạy thực tế các mục ở phần 6.
2. **Layer Visibility** mới có ở engine; chưa có giao diện tạo clip ẩn/hiện.
3. **Camera trong PNG Sequence và video:** vùng cắt (crop) được tính một lần từ camera lúc bắt đầu; khi zoom mạnh có thể cắt mất nhân vật.
4. **Pop mouth:** `mouth_closed` trong zip dùng role `mouth` (ngưỡng mờ dần ở `mouthOpenY` 0.05–0.15) và `mouth_open` ở 0.1–0.24; cần chỉnh lại nếu muốn khẩu hình khác.
5. **Hip Sway** dựa vào tên/`id` để nhận layer dưới; nhân vật khác nên đặt rõ `skirt_*` hoặc tên chứa "lower".
6. **Tương thích ngược `RigParams`:** các trường mới khai báo tùy chọn trong type, nhưng `DEFAULT_RIG_PARAMS` đã có đủ; code ngoài nên dùng `?? 0`.
7. **Audio ghi vào video:** dùng `MediaStreamAudioDestinationNode`; trình duyệt chặn autoplay có thể cần một lần click trước khi phát.
8. **Tooltip và tab mobile:** bố cục Portrait chỉ áp dụng từ `lg` trở lên; dưới đó dùng dock Timeline phía dưới.

---

## 6. Danh sách kiểm thử thủ công đề xuất
- [ ] Studio: nạp zip, 60fps, auto-idle, blink, physics, import/export như cũ.
- [ ] Timeline: Space Play/Pause; kéo thanh trượt khi chọn clip và khi không chọn clip.
- [ ] Kéo clip qua track khác; co giãn mép; thấy đường gióng nam châm.
- [ ] Kéo `⋮⋮` từ bảng thông số vào clip, khoảng trống, vùng track mới.
- [ ] Chọn/bỏ chọn clip nhiều lần: preview không nháy.
- [ ] Thu nhỏ clip xuống 0.08s: không lỗi viền.
- [ ] `HipX/HipZ`: chân đứng yên, váy và thân trên lắc đối trọng.
- [ ] Đặt Rig Pin, kéo, xuất zip, nạp lại: Pin còn nguyên.
- [ ] Nạp audio, Auto-Pop, Rec: video có tiếng.
- [ ] WebM Alpha mở trong Premiere/DaVinci có nền trong suốt.
- [ ] PNG Sequence: đủ frame, trong suốt, đúng độ phân giải.
- [ ] Bật `Ultra 2×`: mesh mượt hơn, FPS vẫn ổn.

---

## 7. Kế hoạch đợt nâng cấp tiếp theo (đề xuất)

### Ưu tiên cao
1. ~~**Khởi tạo `git`** và commit mốc hiện tại để có diff đối chiếu.~~ *(Đã xong: commit `6d2f106` trên `master` — từ đợt sau chỉ cần `git checkout -b v3-...` rồi `git diff 6d2f106`.)*
2. **Kiểm thử thực tế** theo mục 6 và sửa lỗi phát sinh.
3. **Khóa vùng crop khi xuất** theo toàn bộ đường đi của camera track.
4. **UI tạo clip Layer Visibility** (bật/tắt part theo thời gian).
5. **Keyframe tự do trong clip** (nhiều điểm, đường cong riêng từng thông số) thay vì chỉ 4 dạng envelope.

### Ưu tiên trung bình
6. Kéo nhiều clip cùng lúc (multi-select), copy/paste giữa track.
7. Cắt clip (split) tại kim thời gian; ripple khi xóa.
8. Lip-sync tự động theo phoneme (chọn `mouth_closed`/`mouth`/`mouth_open` theo biên độ âm).
9. Lưu/nạp toàn bộ project (model + timeline + audio) trong một gói.
10. Gán Rig Pin vào nhóm part cụ thể từ giao diện (hiện `partIds` mới sửa được qua dữ liệu).

### Ưu tiên thấp / thử nghiệm
11. Physics riêng cho từng Pin (lò xo).
12. Xuất GIF/APNG; xuất theo preset độ phân giải (1080p, 2K, 4K).
13. Preview thu nhỏ (thumbnail) trên clip.
14. Bản đồ phím tắt tùy chỉnh.

### Rủi ro cần theo dõi
- `App.tsx` đã rất dài; nên tách `useTimeline`, `useWorkspaceLayout`, `useRigPins` thành hook riêng trước khi thêm tính năng.
- Nhiều logic theo tên layer (hông, mũi); cân nhắc thêm trường `role`/`group` rõ ràng cho part.
- Giới hạn bộ nhớ khi xuất PNG Sequence dài (nén dồn trong RAM): cần ghi theo lô hoặc cảnh báo khi vượt ~600 frame.

---

## 8. Ghi chú giấy phép
KomaRig dùng giấy phép **MIT** (`package.json`). Có thể sửa đổi tự do; nếu chia sẻ lại mã nguồn thì giữ file `LICENSE` gốc.
