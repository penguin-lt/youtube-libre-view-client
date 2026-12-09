import { Check, Code2, Download, Palette, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import { SPONSOR_CATEGORY_META } from '../lib/format';
import { exportLocalLibraryJson } from '../lib/storage';
import { ACCENT_SWATCHES, THEME_PALETTES } from '../lib/themes';
import {
  PrivacySettings,
  SponsorActionMode,
  SponsorCategory,
  ThemeConfig,
  ThemeId,
} from '../types';

interface SettingsViewProps {
  themeConfig: ThemeConfig;
  privacySettings: PrivacySettings;
  onChangeTheme: (next: ThemeConfig) => void;
  onChangePrivacy: (next: PrivacySettings) => void;
  onImportData: (jsonText: string) => boolean;
  onClearOfflineCache: () => void;
  onWipeAllData: () => void;
}

const SPONSOR_MODES: Array<{ value: SponsorActionMode; label: string }> = [
  { value: 'auto', label: 'Auto-Skip' },
  { value: 'manual', label: 'Prompt' },
  { value: 'show', label: 'Show Bar' },
  { value: 'off', label: 'Off' },
];

export function SettingsView({
  themeConfig,
  privacySettings,
  onChangeTheme,
  onChangePrivacy,
  onImportData,
  onClearOfflineCache,
  onWipeAllData,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const handleSelectTheme = (id: ThemeId) => {
    const palette = THEME_PALETTES[id];
    onChangeTheme({
      ...themeConfig,
      id,
      name: palette.name,
      accentColor: palette.defaultAccent,
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([exportLocalLibraryJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `libreview-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = onImportData(text);
    setImportFeedback(ok ? 'Local library imported.' : 'Invalid backup JSON file.');
    window.setTimeout(() => setImportFeedback(null), 3000);
    e.target.value = '';
  };

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-8 pb-8">
      <div className="pb-4 border-b lv-border">
        <h1 className="text-2xl sm:text-3xl font-bold lv-text">Appearance, SponsorBlock & Privacy</h1>
        <p className="text-sm lv-muted mt-1">
          Every preference stays locally on this device. Zero telemetry, zero ad scripts, zero Google connections.
        </p>
      </div>

      {/* 1. Custom Themes & Surface Styling */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 lv-accent-text" />
          <h2 className="text-lg font-semibold lv-text">Custom Themes</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.values(THEME_PALETTES) as Array<(typeof THEME_PALETTES)[ThemeId]>).map(
            (palette) => {
              const active = themeConfig.id === palette.id;
              return (
                <button
                  key={palette.id}
                  type="button"
                  onClick={() => handleSelectTheme(palette.id)}
                  className={`p-4 lv-radius border text-left transition-colors flex flex-col gap-3 ${
                    active
                      ? 'border-[var(--lv-accent)] lv-elevated'
                      : 'lv-border lv-surface hover:lv-elevated'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold lv-text">{palette.name}</span>
                    {active && <Check className="w-4 h-4 lv-accent-text shrink-0" />}
                  </div>
                  <p className="text-xs lv-muted leading-relaxed">{palette.description}</p>
                  <div className="flex items-center gap-1.5 pt-1">
                    <span
                      className="w-5 h-5 rounded border border-white/15"
                      style={{ backgroundColor: palette.canvas }}
                    />
                    <span
                      className="w-5 h-5 rounded border border-white/15"
                      style={{ backgroundColor: palette.surface }}
                    />
                    <span
                      className="w-5 h-5 rounded border border-white/15"
                      style={{ backgroundColor: palette.defaultAccent }}
                    />
                  </div>
                </button>
              );
            }
          )}
        </div>

        <div className="lv-surface border lv-border lv-radius p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold lv-text mb-2.5">Accent Color</p>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_SWATCHES.map((swatch) => {
                const selected =
                  themeConfig.accentColor.toLowerCase() === swatch.value.toLowerCase();
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    onClick={() =>
                      onChangeTheme({ ...themeConfig, accentColor: swatch.value })
                    }
                    className={`min-h-[38px] px-3 py-1.5 lv-radius-sm border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                      selected
                        ? 'border-[var(--lv-accent)] lv-elevated lv-text'
                        : 'lv-border lv-text hover:lv-elevated'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: swatch.value }}
                    />
                    {swatch.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold lv-text mb-2.5">Corner Geometry</p>
            <div className="flex items-center gap-2">
              {(['sharp', 'balanced', 'soft'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onChangeTheme({ ...themeConfig, cornerStyle: style })}
                  className={`min-h-[38px] px-4 py-1.5 lv-radius-sm border text-xs font-medium capitalize transition-colors ${
                    themeConfig.cornerStyle === style
                      ? 'lv-accent-bg border-transparent'
                      : 'lv-border lv-text hover:lv-elevated'
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. SponsorBlock Configuration */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-lg font-semibold lv-text">SponsorBlock Integration</h2>
          </div>

          <button
            type="button"
            onClick={() =>
              onChangePrivacy({
                ...privacySettings,
                sponsorBlockEnabled: !privacySettings.sponsorBlockEnabled,
              })
            }
            className={`min-h-[38px] px-4 py-1.5 lv-radius-sm text-xs font-semibold border transition-colors ${
              privacySettings.sponsorBlockEnabled
                ? 'lv-accent-bg border-transparent'
                : 'lv-surface lv-border lv-muted'
            }`}
          >
            {privacySettings.sponsorBlockEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <p className="text-xs lv-muted">
          Lookups use a privacy-preserving SHA-256 4-character hash prefix so the exact video ID is never transmitted to SponsorBlock servers.
        </p>

        <div className="lv-surface border lv-border lv-radius divide-y lv-border">
          {(Object.keys(SPONSOR_CATEGORY_META) as SponsorCategory[]).map((cat) => {
            const meta = SPONSOR_CATEGORY_META[cat];
            const currentMode = privacySettings.sponsorCategoryModes[cat] || 'off';
            return (
              <div
                key={cat}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="text-sm font-medium lv-text">{meta.label}</span>
                </div>

                <div className="flex items-center gap-1 p-1 lv-elevated lv-radius-sm w-fit">
                  {SPONSOR_MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() =>
                        onChangePrivacy({
                          ...privacySettings,
                          sponsorCategoryModes: {
                            ...privacySettings.sponsorCategoryModes,
                            [cat]: m.value,
                          },
                        })
                      }
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        currentMode === m.value
                          ? 'lv-accent-bg'
                          : 'lv-muted hover:lv-text'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Privacy & Open Source Guarantee */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 lv-accent-text" />
          <h2 className="text-lg font-semibold lv-text">Privacy & Open Source</h2>
        </div>

        <div className="lv-surface border lv-border lv-radius divide-y lv-border">
          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold lv-text">Strip Tracking Query Parameters</p>
              <p className="text-xs lv-muted mt-0.5">
                Removes si, pp, feature, gclid, fbclid, and utm_* parameters from links and shares.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChangePrivacy({
                  ...privacySettings,
                  stripTrackingParams: !privacySettings.stripTrackingParams,
                })
              }
              className={`min-h-[38px] px-4 py-1.5 lv-radius-sm text-xs font-semibold shrink-0 ${
                privacySettings.stripTrackingParams
                  ? 'lv-accent-bg'
                  : 'lv-elevated lv-muted'
              }`}
            >
              {privacySettings.stripTrackingParams ? 'Active' : 'Off'}
            </button>
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold lv-text">Pause Local Watch History</p>
              <p className="text-xs lv-muted mt-0.5">
                Watch without recording any playback entries in localStorage.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChangePrivacy({
                  ...privacySettings,
                  pauseWatchHistory: !privacySettings.pauseWatchHistory,
                })
              }
              className={`min-h-[38px] px-4 py-1.5 lv-radius-sm text-xs font-semibold shrink-0 ${
                privacySettings.pauseWatchHistory
                  ? 'lv-accent-bg'
                  : 'lv-elevated lv-muted'
              }`}
            >
              {privacySettings.pauseWatchHistory ? 'Paused' : 'Recording Locally'}
            </button>
          </div>

          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold lv-text">Local Data Portability & Wipe</p>
              <p className="text-xs lv-muted mt-0.5">
                Export or import subscriptions, themes, and rules as plain JSON. Licensed under Apache-2.0 / MIT open source.
              </p>
              {importFeedback && (
                <p className="text-xs lv-accent-text mt-1 font-medium">{importFeedback}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="min-h-[38px] px-3.5 py-1.5 lv-elevated border lv-border lv-radius-sm text-xs font-medium lv-text inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-3.5 py-1.5 lv-elevated border lv-border lv-radius-sm text-xs font-medium lv-text inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={onClearOfflineCache}
                className="min-h-[38px] px-3.5 py-1.5 lv-elevated border lv-border lv-radius-sm text-xs font-medium text-amber-400"
              >
                Clear Offline Vault
              </button>
              <button
                type="button"
                onClick={onWipeAllData}
                className="min-h-[38px] px-3.5 py-1.5 lv-elevated border lv-border lv-radius-sm text-xs font-medium text-red-400 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Wipe All Data
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
