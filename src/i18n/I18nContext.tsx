import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ExpressionId, MotionId, PartRole, StageBackground } from '../types/rig';
import {
  LOCALE_OPTIONS,
  TRANSLATIONS,
  getExpressionKey,
  getMotionKey,
  getPartRoleKey,
  getStageBgKey,
  type Locale,
  type TranslationKey,
} from './translations';

const LOCALE_STORAGE_KEY = 'komarig_locale';

function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'zh' || saved === 'en' || saved === 'ja') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined') {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const raw of langs) {
      const lower = (raw || '').toLowerCase();
      if (lower.startsWith('ja')) return 'ja';
      if (lower.startsWith('zh')) return 'zh';
      if (lower.startsWith('en')) return 'en';
    }
  }
  return 'zh';
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  getExprLabel: (id: ExpressionId) => string;
  getMotionLabel: (id: MotionId) => string;
  getStageBgLabel: (id: StageBackground) => string;
  getPartDisplayName: (part: { role: PartRole; name: string }) => string;
  getPresetDisplayName: (id: string, fallbackName: string, short?: boolean) => string;
  formatRelativeTime: (ts: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

// Standard Chinese names emitted by built-in presets or backend decomposition.
// When a part still carries one of these default names, we localize it cleanly by role.
const DEFAULT_ZH_PART_NAMES = new Set([
  '后发',
  '后裙摆/飘带',
  '左双马尾/侧发',
  '右双马尾/侧发',
  '身体/服装',
  '前裙摆/腰饰',
  '脸部基底',
  '左眼',
  '右眼',
  '左瞳孔',
  '右瞳孔',
  '闭眼图层',
  '闭眼表情层',
  '眉毛',
  '嘴巴',
  '嘴巴(闭)',
  '嘴巴(张开)',
  '张嘴图层',
  '前刘海/鬓角',
  '头饰/蝴蝶结',
  '自定义部件',
  '完整人物',
]);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const dict = TRANSLATIONS[locale] || TRANSLATIONS.zh;
      let text: string = dict[key] ?? TRANSLATIONS.zh[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return text;
    },
    [locale]
  );

  useEffect(() => {
    const opt = LOCALE_OPTIONS.find((o) => o.id === locale);
    if (opt) {
      document.documentElement.lang = opt.htmlLang;
    }
    document.title = t('app.pageTitle');
  }, [locale, t]);

  const getExprLabel = useCallback((id: ExpressionId) => t(getExpressionKey(id)), [t]);
  const getMotionLabel = useCallback((id: MotionId) => t(getMotionKey(id)), [t]);
  const getStageBgLabel = useCallback((id: StageBackground) => t(getStageBgKey(id)), [t]);

  const getPartDisplayName = useCallback(
    (part: { role: PartRole; name: string }) => {
      if (locale === 'zh') return part.name;
      if (DEFAULT_ZH_PART_NAMES.has(part.name)) {
        return t(getPartRoleKey(part.role));
      }
      return part.name;
    },
    [locale, t]
  );

  const getPresetDisplayName = useCallback(
    (id: string, fallbackName: string, short = false) => {
      if (id === 'preset-gothic-twintail-atelier') {
        return t(short ? 'preset.gothicShort' : 'preset.gothic');
      }
      if (id === 'preset-cyber-silver-atelier') {
        return t(short ? 'preset.cyberShort' : 'preset.cyber');
      }
      return fallbackName;
    },
    [t]
  );

  const formatRelativeTime = useCallback(
    (ts: number) => {
      if (!ts) return '';
      const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (diffSec < 60) return t('time.justNow');
      if (diffSec < 3600) return t('time.minsAgo', { n: Math.floor(diffSec / 60) });
      if (diffSec < 86400) return t('time.hoursAgo', { n: Math.floor(diffSec / 3600) });
      const d = new Date(ts);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${mm}-${dd} ${hh}:${min}`;
    },
    [t]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      getExprLabel,
      getMotionLabel,
      getStageBgLabel,
      getPartDisplayName,
      getPresetDisplayName,
      formatRelativeTime,
    }),
    [
      locale,
      setLocale,
      t,
      getExprLabel,
      getMotionLabel,
      getStageBgLabel,
      getPartDisplayName,
      getPresetDisplayName,
      formatRelativeTime,
    ]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
