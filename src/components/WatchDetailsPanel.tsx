import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Headphones,
  Share2,
  Shield,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { formatDuration, formatViews, SPONSOR_CATEGORY_META } from '../lib/format';
import { sanitizeCleanShareUrl } from '../lib/storage';
import {
  DownloadProgress,
  SponsorSegment,
  StreamFormat,
  VideoDetail,
  VideoSummary,
} from '../types';
import { VideoCard } from './VideoCard';

interface WatchDetailsPanelProps {
  video: VideoDetail;
  activeFormat: StreamFormat | null;
  sponsorSegments: SponsorSegment[];
  isSubscribed: boolean;
  isOfflineSaved: boolean;
  isOfflineSource: boolean;
  isAudioOnly: boolean;
  downloadProgress?: DownloadProgress;
  offlineIds: Set<string>;
  onToggleSubscribe: () => void;
  onStartOfflineDownload: (format: StreamFormat) => void;
  onDeleteOfflineDownload: () => void;
  onToggleAudioOnly: () => void;
  onSeekTo: (seconds: number) => void;
  onSelectRelated: (video: VideoSummary) => void;
}

export function WatchDetailsPanel({
  video,
  activeFormat,
  sponsorSegments,
  isSubscribed,
  isOfflineSaved,
  isOfflineSource,
  isAudioOnly,
  downloadProgress,
  offlineIds,
  onToggleSubscribe,
  onStartOfflineDownload,
  onDeleteOfflineDownload,
  onToggleAudioOnly,
  onSeekTo,
  onSelectRelated,
}: WatchDetailsPanelProps) {
  const [descExpanded, setDescExpanded] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const handleCopyCleanLink = async () => {
    const cleanUrl = sanitizeCleanShareUrl(video.id);
    try {
      await navigator.clipboard.writeText(cleanUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const downloadableFormat = activeFormat || video.formats[0] || video.audioFormats[0] || null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 mt-4">
      {/* Left main metadata & SponsorBlock details */}
      <div className="flex flex-col gap-5 min-w-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold leading-snug lv-text">{video.title}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2 text-xs sm:text-sm lv-muted">
            <span className="tabular-nums">{formatViews(video.viewsCount)}</span>
            <span aria-hidden="true">·</span>
            <span>{video.publishedText}</span>
            <span aria-hidden="true">·</span>
            <span>
              {isOfflineSource
                ? 'Local IndexedDB Vault'
                : video.sourceMode === 'direct-stream'
                ? 'Direct YouTube Stream'
                : 'YouTube No-Cookie Player'}
            </span>
          </div>
        </div>

        {/* Channel & primary action bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b lv-border">
          <div className="flex items-center justify-between sm:justify-start gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full lv-elevated border lv-border flex items-center justify-center font-display font-bold text-sm lv-text shrink-0">
                {video.channelName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-sm lv-text truncate">
                    {video.channelName}
                  </span>
                  {video.channelVerified && (
                    <CheckCircle2 className="w-4 h-4 lv-muted shrink-0" />
                  )}
                </div>
                {video.subscriberText && (
                  <p className="text-xs lv-muted tabular-nums">{video.subscriberText}</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleSubscribe}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold lv-radius-sm border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                isSubscribed
                  ? 'lv-elevated lv-border lv-text'
                  : 'lv-accent-bg border-transparent'
              }`}
            >
              {isSubscribed ? (
                <>
                  <BellOff className="w-3.5 h-3.5" />
                  Subscribed
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  Subscribe
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleAudioOnly}
              className={`min-h-[40px] px-3.5 py-2 text-xs font-medium lv-radius-sm border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                isAudioOnly
                  ? 'lv-accent-bg border-transparent'
                  : 'lv-surface lv-border lv-text hover:lv-elevated'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              {isAudioOnly ? 'Audio Active' : 'Background Audio'}
            </button>

            {isOfflineSaved ? (
              <button
                type="button"
                onClick={onDeleteOfflineDownload}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium lv-radius-sm border lv-border lv-surface text-emerald-400 hover:text-red-400 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Saved Offline
              </button>
            ) : downloadProgress ? (
              <div className="min-h-[40px] px-3.5 py-2 text-xs font-medium lv-radius-sm border lv-border lv-surface lv-text whitespace-nowrap inline-flex items-center gap-2 font-mono tabular-nums">
                <span>Saving {downloadProgress.percent}%</span>
              </div>
            ) : (
              <button
                type="button"
                disabled={!downloadableFormat}
                onClick={() => downloadableFormat && onStartOfflineDownload(downloadableFormat)}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium lv-radius-sm border lv-border lv-surface lv-text hover:lv-elevated disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Save Offline
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyCleanLink}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium lv-radius-sm border lv-border lv-surface lv-text hover:lv-elevated transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              {copiedShare ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Clean Link Copied
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  Share Clean URL
                </>
              )}
            </button>
          </div>
        </div>

        {/* Description box */}
        {video.description && (
          <div className="lv-surface border lv-border lv-radius p-4">
            <p
              className={`text-sm leading-relaxed lv-text whitespace-pre-line ${
                descExpanded ? '' : 'line-clamp-3'
              }`}
            >
              {video.description}
            </p>
            <button
              type="button"
              onClick={() => setDescExpanded((p) => !p)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold lv-accent-text hover:underline"
            >
              {descExpanded ? (
                <>
                  Show less <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Show full description <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        )}

        {/* Chapters & SponsorBlock Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Chapters */}
          <section className="lv-surface border lv-border lv-radius p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold lv-text inline-flex items-center gap-2">
                <Clock className="w-4 h-4 lv-muted" />
                Chapters
              </h2>
              <span className="text-xs lv-muted tabular-nums">
                {video.chapters.length} markers
              </span>
            </div>

            {video.chapters.length === 0 ? (
              <p className="text-xs lv-muted">No chapter markers provided for this video.</p>
            ) : (
              <ul className="divide-y lv-border">
                {video.chapters.map((chap, idx) => (
                  <li key={`${chap.startSeconds}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onSeekTo(chap.startSeconds)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:lv-accent-text transition-colors"
                    >
                      <span className="text-xs font-medium lv-text truncate">{chap.title}</span>
                      <span className="text-xs font-mono tabular-nums lv-muted shrink-0">
                        {formatDuration(chap.startSeconds)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* SponsorBlock Segments */}
          <section className="lv-surface border lv-border lv-radius p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold lv-text inline-flex items-center gap-2">
                <Shield className="w-4 h-4 lv-muted" />
                SponsorBlock Segments
              </h2>
              <span className="text-xs lv-muted tabular-nums">
                {sponsorSegments.length} detected
              </span>
            </div>

            {sponsorSegments.length === 0 ? (
              <p className="text-xs lv-muted">
                No community SponsorBlock segments matched via SHA-256 prefix lookup.
              </p>
            ) : (
              <ul className="divide-y lv-border">
                {sponsorSegments.map((seg) => {
                  const meta = SPONSOR_CATEGORY_META[seg.category];
                  return (
                    <li key={seg.UUID}>
                      <button
                        type="button"
                        onClick={() => onSeekTo(seg.segment[0])}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity"
                      >
                        <span className="inline-flex items-center gap-2 text-xs font-medium lv-text truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta?.color || '#22C55E' }}
                          />
                          {meta?.label || seg.category}
                        </span>
                        <span className="text-xs font-mono tabular-nums lv-muted shrink-0">
                          {formatDuration(seg.segment[0])} – {formatDuration(seg.segment[1])}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Right column: Related / Up Next */}
      <aside className="flex flex-col gap-3 min-w-0">
        <h2 className="text-sm font-semibold lv-text">Up Next</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
          {video.relatedVideos.map((rel) => (
            <VideoCard
              key={rel.id}
              video={rel}
              compact
              isOfflineSaved={offlineIds.has(rel.id)}
              onSelect={onSelectRelated}
            />
          ))}
        </div>
      </aside>
    </div>
  );
}
