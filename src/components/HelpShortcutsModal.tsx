import React, { useEffect, useState } from 'react';
import {
  X,
  Keyboard,
  Film,
  LayoutGrid,
  SlidersHorizontal,
  Clapperboard,
  Paintbrush,
} from 'lucide-react';

export interface HelpShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

type HelpTabId = 'timeline' | 'paint' | 'workspace' | 'params' | 'export';

interface ShortcutEntry {
  keys: string[];
  label: string;
  detail?: string;
}

interface TipEntry {
  badge: string;
  title: string;
  detail: string;
}

const TIMELINE_SHORTCUTS: ShortcutEntry[] = [
  { keys: ['Space'], label: 'Phát / Tạm dừng' },
  { keys: ['←', '→'], label: 'Tua 0.05s', detail: 'Giữ Shift: 0.25s' },
  { keys: ['N'], label: 'Bật / tắt Nam châm' },
  { keys: ['S'], label: 'Cắt clip tại Playhead' },
  { keys: ['I', 'O'], label: 'Đặt Work Area' },
  { keys: ['M'], label: 'Thêm Marker' },
  { keys: ['[', ']'], label: 'Nhảy Marker' },
  { keys: ['Ctrl+D'], label: 'Nhân bản' },
  { keys: ['Ctrl+Z', 'Y'], label: 'Hoàn tác / Làm lại' },
  { keys: ['Chuột phải'], label: 'Menu NLE & chèn nhanh từ bảng khác' },
  { keys: ['Double-click Clip'], label: 'Nhảy Playhead tới giữa clip' },
  { keys: ['Shift+Scrub'], label: 'Hít nam châm' },
];

const WORKSPACE_TIPS: TipEntry[] = [
  {
    badge: 'Gộp Tab',
    title: 'Kéo thanh tiêu đề vùng',
    detail: 'Thả đè lên vùng khác để gộp thành nhóm Tab kiểu After Effects.',
  },
  {
    badge: 'Tách Cột',
    title: 'Kéo tab ra rìa Trái / Phải',
    detail: 'Tạo cột dock mới độc lập theo chiều ngang.',
  },
  {
    badge: 'Căn Lại',
    title: 'Double-click rãnh chia',
    detail: 'Tự động căn chỉnh lại kích thước các vùng.',
  },
  {
    badge: 'Layout',
    title: 'Menu Bố cục',
    detail: 'Tự căn chỉnh, thu gọn panel hoặc đổi Theme Sáng / Tối.',
  },
];

const PARAMS_PARTS_TIPS: TipEntry[] = [
  {
    badge: 'Xem Trước',
    title: 'Kéo thanh trượt',
    detail: 'Xem trước trực tiếp trên stage, không tự đẻ clip.',
  },
  {
    badge: 'Ghi Key',
    title: 'Double-click thanh trượt hoặc kéo xuống Track',
    detail: 'Nhập chính xác giá trị hoặc tạo clip trực tiếp lên Timeline.',
  },
  {
    badge: 'Hoàn Tác Nhanh',
    title: 'Bấm Ctrl+Z ngay khi đang giữ chuột kéo',
    detail: 'Quay thẳng về mức ban đầu trước khi kéo.',
  },
  {
    badge: 'Z-Index',
    title: 'Kéo tay cầm lớp Parts',
    detail: 'Sắp xếp lại thứ tự hiển thị trước / sau (Z-index).',
  },
  {
    badge: 'Thay Ảnh',
    title: 'Thả file PNG ngoài máy lên lớp Parts',
    detail: 'Thay thế nhanh ảnh của lớp hiện tại.',
  },
];

const ANIME_EXPORT_TIPS: TipEntry[] = [
  {
    badge: '0–60 FPS',
    title: 'Stepped FPS',
    detail: '12fps On-Twos cổ điển, 24fps Anime điện ảnh.',
  },
  {
    badge: 'On-Twos',
    title: 'Tách nhịp tóc & vật lý',
    detail: 'Giữ nhịp On-Twos riêng cho tóc và chuyển động vật lý mượt tự nhiên.',
  },
  {
    badge: 'Deliver',
    title: 'Tab Xuất (Deliver)',
    detail: 'Quy trình hậu kỳ: Bake Physics, Seeded Idle, Linter, Render Queue.',
  },
];

const PAINT_SHORTCUTS: ShortcutEntry[] = [
  { keys: ['B', 'E'], label: 'Bút vẽ / Tẩy', detail: 'Mỗi công cụ lưu thông số riêng biệt' },
  { keys: ['I'], label: 'Ống hút màu', detail: 'Tự quay về Bút vẽ sau khi chấm' },
  { keys: ['Alt+Click'], label: 'Chấm màu nhanh / Mẫu Clone' },
  { keys: ['Shift+Cuộn'], label: 'Chỉnh cỡ nét (Size)', detail: 'Hoạt động cho Cọ, Tẩy, Clone, Làm mịn' },
  { keys: ['[', ']'], label: 'Giảm / Tăng cỡ nét' },
  { keys: ['S', 'U', 'G', 'V'], label: 'Clone / Làm mịn / Đổ màu / Biến đổi' },
  { keys: ['Space+Kéo'], label: 'Di chuyển khung vẽ (Pan)' },
  { keys: ['Cuộn chuột'], label: 'Phóng to / Thu nhỏ tại con trỏ' },
  { keys: ['Shift+Click'], label: 'Vẽ đường thẳng nối nét trước' },
  { keys: ['H', 'R', 'A', '0'], label: 'Lật H / Ref / Alpha Mask / Fit' },
  { keys: ['Ctrl+Z', 'Y'], label: 'Hoàn tác / Làm lại (30 bước)' },
  { keys: ['Ctrl+Enter'], label: 'Áp dụng lớp vẽ vào Rig WebGL' },
];

const TABS: Array<{
  id: HelpTabId;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'timeline', label: 'Timeline & NLE', icon: Film },
  { id: 'paint', label: 'Vẽ bù (4.0)', icon: Paintbrush },
  { id: 'workspace', label: 'Workspace & Dock', icon: LayoutGrid },
  { id: 'params', label: 'Tham số & Parts', icon: SlidersHorizontal },
  { id: 'export', label: 'Anime & Xuất', icon: Clapperboard },
];

export const HelpShortcutsModal: React.FC<HelpShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<HelpTabId>('timeline');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1917]/45 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Phím tắt & Hướng dẫn nhanh"
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl overflow-hidden flex flex-col text-[#1A1917]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5 border-b border-[#E4DFD5] bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#EEF2FD] text-[#254EDB] flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#1A1917] truncate">
                Phím tắt &amp; Mẹo thao tác nhanh
              </h2>
              <p className="text-[11px] text-[#7A746C] truncate">
                Tra cứu nhanh quy trình NLE, Dock, Tham số và Xuất Anime
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-[#7A746C] hover:text-[#1A1917] hover:bg-[#F2EFE8] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Tabs */}
        <div className="px-4 pt-2.5 pb-0 border-b border-[#E4DFD5] bg-white/80 flex items-center gap-1 overflow-x-auto shrink-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'border-[#254EDB] text-[#254EDB]'
                    : 'border-transparent text-[#7A746C] hover:text-[#1A1917]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto atelier-scroll p-4 sm:p-5">
          {activeTab === 'timeline' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TIMELINE_SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-[#E4DFD5] bg-white px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#1A1917] leading-snug">
                      {item.label}
                    </div>
                    {item.detail && (
                      <div className="text-[10.5px] text-[#7A746C] mt-0.5">
                        {item.detail}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k, idx) => (
                      <React.Fragment key={k}>
                        {idx > 0 && (
                          <span className="text-[10px] text-[#7A746C]">/</span>
                        )}
                        <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] font-mono text-[10.5px] font-semibold text-[#254EDB] whitespace-nowrap">
                          {k}
                        </kbd>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'paint' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PAINT_SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-[#E4DFD5] bg-white px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#1A1917] leading-snug">
                      {item.label}
                    </div>
                    {item.detail && (
                      <div className="text-[10.5px] text-[#7A746C] mt-0.5">
                        {item.detail}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k, idx) => (
                      <React.Fragment key={k}>
                        {idx > 0 && (
                          <span className="text-[10px] text-[#7A746C]">/</span>
                        )}
                        <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-[#E4DFD5] bg-[#FAF8F4] font-mono text-[10.5px] font-semibold text-[#254EDB] whitespace-nowrap">
                          {k}
                        </kbd>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'workspace' && (
            <div className="space-y-2">
              {WORKSPACE_TIPS.map((tip) => (
                <TipRow key={tip.title} tip={tip} />
              ))}
            </div>
          )}

          {activeTab === 'params' && (
            <div className="space-y-2">
              {PARAMS_PARTS_TIPS.map((tip) => (
                <TipRow key={tip.title} tip={tip} />
              ))}
            </div>
          )}

          {activeTab === 'export' && (
            <div className="space-y-2">
              {ANIME_EXPORT_TIPS.map((tip) => (
                <TipRow key={tip.title} tip={tip} />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 sm:px-5 border-t border-[#E4DFD5] bg-white flex items-center justify-between text-[11px] text-[#7A746C] shrink-0">
          <span>
            Nhấn{' '}
            <kbd className="px-1.5 py-0.5 rounded border border-[#E4DFD5] bg-[#FAF8F4] font-mono text-[10px] font-semibold text-[#1A1917]">
              Esc
            </kbd>{' '}
            hoặc nhấp ra ngoài để đóng
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] hover:bg-[#F2EFE8] text-xs font-semibold text-[#1A1917] transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

const TipRow: React.FC<{ tip: TipEntry }> = ({ tip }) => (
  <div className="flex items-start gap-3 rounded-xl border border-[#E4DFD5] bg-white px-3.5 py-2.5">
    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EEF2FD] text-[#254EDB] text-[10.5px] font-semibold whitespace-nowrap shrink-0 mt-0.5">
      {tip.badge}
    </span>
    <div className="min-w-0">
      <div className="text-xs font-semibold text-[#1A1917]">{tip.title}</div>
      <div className="text-[11.5px] text-[#7A746C] mt-0.5 leading-relaxed">
        {tip.detail}
      </div>
    </div>
  </div>
);

export default HelpShortcutsModal;
