import { SponsorCategory } from '../types';

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatViews(count: number): string {
  if (!count || count <= 0) return 'Open stream';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M views`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K views`;
  return `${count} views`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export const SPONSOR_CATEGORY_META: Record<
  SponsorCategory,
  { label: string; color: string; shortLabel: string }
> = {
  sponsor: { label: 'Paid Sponsor', color: '#22C55E', shortLabel: 'Sponsor' },
  intro: { label: 'Intro / Intermission', color: '#06B6D4', shortLabel: 'Intro' },
  outro: { label: 'Endcards / Credits', color: '#3B82F6', shortLabel: 'Outro' },
  selfpromo: { label: 'Self-Promotion', color: '#EAB308', shortLabel: 'Promo' },
  interaction: { label: 'Interaction Reminder', color: '#EC4899', shortLabel: 'Reminder' },
  preview: { label: 'Preview / Recap', color: '#8B5CF6', shortLabel: 'Recap' },
  music_offtopic: { label: 'Non-Music Section', color: '#F97316', shortLabel: 'Off-Topic' },
  filler: { label: 'Filler / Tangent', color: '#A855F7', shortLabel: 'Filler' },
};
