import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  ExternalLink,
  Server,
  Plug,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react';
import {
  type ApiProviderMode,
  type StoredApiProfiles,
  PROVIDER_DEFAULTS,
  RELAY_PRESETS,
  getActiveApiConfig,
  getStoredApiProfiles,
  setStoredApiProfiles,
  testConnectionApi,
} from '../services/api';
import { useI18n } from '../i18n/I18nContext';

interface ApiSettingsModalProps {
  open: boolean;
  hasServerKey: boolean;
  onClose: () => void;
  onKeySaved: () => void;
}

export const ApiSettingsModal: React.FC<ApiSettingsModalProps> = ({
  open,
  hasServerKey,
  onClose,
  onKeySaved,
}) => {
  const { t } = useI18n();
  const [profiles, setProfiles] = useState<StoredApiProfiles>(() => getStoredApiProfiles());
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (open) {
      setProfiles(getStoredApiProfiles());
      setTestResult(null);
    }
  }, [open]);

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

  const activeProvider: ApiProviderMode = profiles.activeProvider;
  const relayHasKey = Boolean(profiles.relay.apiKey.trim());
  const googleHasKey = Boolean(profiles.google.apiKey.trim());

  const handleProviderSwitch = (nextProvider: ApiProviderMode) => {
    setTestResult(null);
    setProfiles((prev) => ({
      ...prev,
      activeProvider: nextProvider,
    }));
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const activeCfg = getActiveApiConfig(profiles);
      const res = await testConnectionApi(activeCfg);
      const modelSummary = res.layerModel
        ? t('api.testModelSummaryLayer', { layer: res.layerModel, image: res.imageModel })
        : t('api.testModelSummaryImage', { image: res.imageModel });
      setTestResult({
        ok: true,
        msg: `${res.message} · ${modelSummary}`,
      });
    } catch (err: any) {
      setTestResult({
        ok: false,
        msg: err?.message || t('api.testFailed'),
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = () => {
    setStoredApiProfiles(profiles);
    setSavedToast(true);
    onKeySaved();
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 550);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1917]/45 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] rounded-2xl border border-[#DFD9CE] bg-[#FAF8F4] shadow-2xl overflow-hidden flex flex-col text-[#1A1917]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E5E0D6] bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#254EDB]/10 text-[#254EDB] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#1A1917] truncate">{t('api.title')}</h2>
              <p className="text-[11px] text-[#7A746C] line-clamp-2">
                {t('api.subtitle')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7A746C] hover:text-[#1A1917] hover:bg-[#EFECE4] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto atelier-scroll p-4 sm:p-5 space-y-4">
          {/* 2 Independent Provider Cards */}
          <div>
            <label className="text-xs font-semibold text-[#1A1917] block mb-2">
              {t('api.chooseChannel')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleProviderSwitch('relay')}
                className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                  activeProvider === 'relay'
                    ? 'border-[#254EDB] bg-[#254EDB]/[0.07] shadow-xs'
                    : 'border-[#E5E0D6] bg-white hover:border-[#CBC4B7]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <Server
                    className={`w-4 h-4 ${
                      activeProvider === 'relay' ? 'text-[#254EDB]' : 'text-[#8C867D]'
                    }`}
                  />
                  <div className="flex items-center gap-1">
                    {relayHasKey && (
                      <span
                        title={t('api.relayKeyFilled')}
                        className="w-2 h-2 rounded-full bg-[#1F8A5B]"
                      />
                    )}
                    <span
                      className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${
                        activeProvider === 'relay'
                          ? 'bg-[#254EDB] text-white'
                          : 'bg-[#F2EFE8] text-[#7A746C]'
                      }`}
                    >
                      {t('api.relayBadge')}
                    </span>
                  </div>
                </div>
                <div className="text-[13px] font-bold text-[#1A1917]">{t('api.relayTitle')}</div>
                <div className="text-[10.5px] text-[#6D675F] mt-0.5">
                  {t('api.relaySub')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleProviderSwitch('google')}
                className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                  activeProvider === 'google'
                    ? 'border-[#254EDB] bg-[#254EDB]/[0.07] shadow-xs'
                    : 'border-[#E5E0D6] bg-white hover:border-[#CBC4B7]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <Sparkles
                    className={`w-4 h-4 ${
                      activeProvider === 'google' ? 'text-[#254EDB]' : 'text-[#8C867D]'
                    }`}
                  />
                  <div className="flex items-center gap-1">
                    {googleHasKey && (
                      <span
                        title={t('api.googleKeyFilled')}
                        className="w-2 h-2 rounded-full bg-[#1F8A5B]"
                      />
                    )}
                    <span
                      className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded ${
                        activeProvider === 'google'
                          ? 'bg-[#254EDB] text-white'
                          : 'bg-[#F2EFE8] text-[#7A746C]'
                      }`}
                    >
                      {t('api.googleBadge')}
                    </span>
                  </div>
                </div>
                <div className="text-[13px] font-bold text-[#1A1917]">{t('api.googleTitle')}</div>
                <div className="text-[10.5px] text-[#6D675F] mt-0.5">
                  {t('api.googleSub')}
                </div>
              </button>
            </div>
            <p className="text-[11px] text-[#6D675F] mt-2 bg-white border border-[#EAE5DC] rounded-lg px-3 py-2 leading-relaxed">
              {activeProvider === 'relay' ? t('api.relayDesc') : t('api.googleDesc')}
            </p>
          </div>

          {/* Independent Form Panel: RELAY */}
          {activeProvider === 'relay' ? (
            <div className="space-y-4 rounded-xl border border-[#E5E0D6] bg-white p-4">
              {/* VibeShell Free Quota Callout */}
              <div className="rounded-xl border border-[#254EDB]/25 bg-[#EEF2FD]/75 px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#254EDB] shrink-0" />
                  <p className="text-[11.5px] text-[#1E3A8A] leading-snug">
                    {t('api.vibeShellFreeBanner')}
                  </p>
                </div>
                <a
                  href={PROVIDER_DEFAULTS.relay.keyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#254EDB] hover:bg-[#1D40BC] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition shrink-0 whitespace-nowrap"
                >
                  {t('api.vibeShellFreeCta')}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Base URL */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-[#1A1917]">
                    {t('api.relayBaseUrl')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    {RELAY_PRESETS.map((preset) => {
                      const active = profiles.relay.baseUrl.replace(/\/+$/, '') === preset.baseUrl;
                      const presetLabel = preset.baseUrl.includes('vibeshell.ai')
                        ? t('api.relayPresetDefault')
                        : preset.label;
                      return (
                        <button
                          key={preset.baseUrl}
                          type="button"
                          onClick={() =>
                            setProfiles((p) => ({
                              ...p,
                              relay: {
                                ...p.relay,
                                baseUrl: preset.baseUrl,
                                layerModel: preset.layerModel,
                                imageModel: preset.imageModel,
                                visionModel: preset.visionModel,
                              },
                            }))
                          }
                          className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition cursor-pointer ${
                            active
                              ? 'border-[#254EDB]/40 bg-[#254EDB]/10 text-[#254EDB]'
                              : 'border-[#DFD9CE] bg-[#FAF8F4] text-[#5D5851] hover:border-[#254EDB]/40'
                          }`}
                        >
                          {presetLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  type="url"
                  value={profiles.relay.baseUrl}
                  onChange={(e) =>
                    setProfiles((p) => ({
                      ...p,
                      relay: { ...p.relay, baseUrl: e.target.value },
                    }))
                  }
                  placeholder="https://vibeshell.ai/v1"
                  className="w-full rounded-xl border border-[#DCD6C9] bg-[#FAF8F4] px-3.5 py-2.5 text-xs font-mono-num text-[#1A1917] placeholder:text-[#9E978D] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                />
                <p className="text-[10.5px] text-[#7A746C]">
                  {t('api.relayUrlHelp')}
                </p>
              </div>

              {/* Relay API Key (completely separate from Google Key) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-[#1A1917]">
                    {t('api.relayKeyLabel')}
                  </label>
                  <a
                    href={PROVIDER_DEFAULTS.relay.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-[#254EDB]/25 bg-[#254EDB]/8 hover:bg-[#254EDB]/15 px-2 py-0.5 text-[11px] font-semibold text-[#254EDB] transition"
                  >
                    {t('api.getVibeShellKey')}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <input
                  key="relay-api-key-input"
                  type="password"
                  autoComplete="off"
                  value={profiles.relay.apiKey}
                  onChange={(e) =>
                    setProfiles((p) => ({
                      ...p,
                      relay: { ...p.relay, apiKey: e.target.value },
                    }))
                  }
                  placeholder={t('api.relayKeyPlaceholder')}
                  className="w-full rounded-xl border border-[#DCD6C9] bg-[#FAF8F4] px-3.5 py-2.5 text-xs font-mono-num text-[#1A1917] placeholder:text-[#9E978D] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Advanced Models for Relay */}
              <div className="pt-1 border-t border-[#F0ECE3]">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full py-1 flex items-center justify-between gap-2 text-xs font-semibold text-[#4C4843] hover:text-[#1A1917] transition cursor-pointer"
                >
                  <span className="truncate text-left">
                    {t('api.relayModelsToggle', {
                      model:
                        profiles.relay.layerModel ||
                        (profiles.relay.baseUrl.includes('vibeshell.ai')
                          ? 'google/nano-banana-3-layer-decomposition'
                          : t('api.fallbackImageModel')),
                    })}
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  )}
                </button>
                {showAdvanced && (
                  <div className="mt-2 space-y-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#5D5851] flex items-center justify-between gap-2">
                        <span>{t('api.layerModelLabel')}</span>
                        <span className="text-[10px] text-[#8C867D] font-normal">
                          {t('api.layerModelOptional')}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={profiles.relay.layerModel}
                        onChange={(e) =>
                          setProfiles((p) => ({
                            ...p,
                            relay: { ...p.relay, layerModel: e.target.value },
                          }))
                        }
                        placeholder="google/nano-banana-3-layer-decomposition"
                        className="w-full rounded-lg border border-[#DCD6C9] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-mono-num text-[#1A1917] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-[#5D5851]">
                          {t('api.imageModelLabel')}
                        </label>
                        <input
                          type="text"
                          value={profiles.relay.imageModel}
                          onChange={(e) =>
                            setProfiles((p) => ({
                              ...p,
                              relay: { ...p.relay, imageModel: e.target.value },
                            }))
                          }
                          placeholder="google/gemini-nano-banana-3"
                          className="w-full rounded-lg border border-[#DCD6C9] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-mono-num text-[#1A1917] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-[#5D5851]">
                          {t('api.visionModelLabel')}
                        </label>
                        <input
                          type="text"
                          value={profiles.relay.visionModel}
                          onChange={(e) =>
                            setProfiles((p) => ({
                              ...p,
                              relay: { ...p.relay, visionModel: e.target.value },
                            }))
                          }
                          placeholder="google/gemini-4-neon"
                          className="w-full rounded-lg border border-[#DCD6C9] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-mono-num text-[#1A1917] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Independent Form Panel: GOOGLE OFFICIAL */
            <div className="space-y-4 rounded-xl border border-[#E5E0D6] bg-white p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-[#1A1917]">
                    {t('api.googleKeyLabel')}
                  </label>
                  <div className="flex items-center gap-2">
                    {hasServerKey && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1F8A5B]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t('api.serverConfigured')}
                      </span>
                    )}
                    <a
                      href={PROVIDER_DEFAULTS.google.keyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-[#254EDB]/25 bg-[#254EDB]/8 hover:bg-[#254EDB]/15 px-2 py-0.5 text-[11px] font-semibold text-[#254EDB] transition"
                    >
                      {t('api.getGoogleKey')}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <input
                  key="google-api-key-input"
                  type="password"
                  autoComplete="off"
                  value={profiles.google.apiKey}
                  onChange={(e) =>
                    setProfiles((p) => ({
                      ...p,
                      google: { ...p.google, apiKey: e.target.value },
                    }))
                  }
                  placeholder={t('api.googleKeyPlaceholder')}
                  className="w-full rounded-xl border border-[#DCD6C9] bg-[#FAF8F4] px-3.5 py-2.5 text-xs font-mono-num text-[#1A1917] placeholder:text-[#9E978D] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Advanced Models for Google */}
              <div className="pt-1 border-t border-[#F0ECE3]">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full py-1 flex items-center justify-between text-xs font-semibold text-[#4C4843] hover:text-[#1A1917] transition cursor-pointer"
                >
                  <span>{t('api.googleModelsToggle', { model: profiles.google.imageModel })}</span>
                  {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showAdvanced && (
                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#5D5851]">
                        {t('api.googleImageModelLabel')}
                      </label>
                      <input
                        type="text"
                        value={profiles.google.imageModel}
                        onChange={(e) =>
                          setProfiles((p) => ({
                            ...p,
                            google: { ...p.google, imageModel: e.target.value },
                          }))
                        }
                        placeholder="gemini-nano-banana-3"
                        className="w-full rounded-lg border border-[#DCD6C9] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-mono-num text-[#1A1917] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#5D5851]">
                        {t('api.visionModelLabel')}
                      </label>
                      <input
                        type="text"
                        value={profiles.google.visionModel}
                        onChange={(e) =>
                          setProfiles((p) => ({
                            ...p,
                            google: { ...p.google, visionModel: e.target.value },
                          }))
                        }
                        placeholder="gemini-3.8-flash"
                        className="w-full rounded-lg border border-[#DCD6C9] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-mono-num text-[#1A1917] focus:border-[#254EDB] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <p className="text-[11px] text-[#7A746C] flex items-center gap-1.5 px-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#8C867D] shrink-0" />
            {t('api.storageNotice')}
          </p>

          {/* Connection Test Result (compact scrollable, never stretches modal) */}
          {testResult && (
            <div
              className={`rounded-xl border p-3 flex items-start gap-2 text-xs ${
                testResult.ok
                  ? 'border-[#1F8A5B]/35 bg-[#1F8A5B]/10 text-[#14532D]'
                  : 'border-[#E85D2A]/35 bg-[#E85D2A]/10 text-[#9A3412]'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[#1F8A5B] shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-[#E85D2A] shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0 max-h-24 overflow-y-auto atelier-scroll break-words leading-relaxed pr-1">
                {testResult.msg}
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                {!testResult.ok && (
                  <button
                    type="button"
                    title={t('api.copyError')}
                    onClick={() => navigator.clipboard?.writeText(testResult.msg)}
                    className="p-1 rounded hover:bg-black/5 text-current opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title={t('api.closeAlert')}
                  onClick={() => setTestResult(null)}
                  className="p-1 rounded hover:bg-black/5 text-current opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-t border-[#E5E0D6] bg-white flex flex-wrap items-center justify-between gap-2 shrink-0 pb-safe">
          <button
            type="button"
            onClick={handleTest}
            disabled={isTesting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCD6C9] bg-[#FAF8F4] hover:border-[#254EDB]/50 hover:text-[#254EDB] disabled:opacity-50 px-3 sm:px-3.5 py-2 text-xs font-semibold text-[#2A2825] transition cursor-pointer whitespace-nowrap"
          >
            {isTesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#254EDB]" />
            ) : (
              <Plug className="w-3.5 h-3.5" />
            )}
            {t('api.testBtn')}
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={onClose}
              className="rounded-xl border border-[#DCD6C9] bg-white hover:bg-[#F2EFE8] px-3.5 sm:px-4 py-2 text-xs font-medium text-[#4C4843] cursor-pointer whitespace-nowrap"
            >
              {t('api.cancel')}
            </button>
            <button
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#254EDB] hover:bg-[#1D40BC] px-4 sm:px-5 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer whitespace-nowrap"
            >
              {savedToast ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t('api.saved')}
                </>
              ) : (
                t('api.saveAndEnable')
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
