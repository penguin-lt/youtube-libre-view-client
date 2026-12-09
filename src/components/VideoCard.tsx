import { CheckCircle2, Download, Film, Play } from 'lucide-react';
import { useState } from 'react';
import { formatDuration, formatViews } from '../lib/format';
import { VideoSummary } from '../types';

interface VideoCardProps {
  video: VideoSummary;
  isOfflineSaved?: boolean;
  isActive?: boolean;
  compact?: boolean;
  onSelect: (video: VideoSummary) => void;
}

export function VideoCard({
  video,
  isOfflineSaved = false,
  isActive = false,
  compact = false,
  onSelect,
}: VideoCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article
      className={`group flex flex-col cursor-pointer transition-transform duration-150 ${
        compact ? 'gap-2' : 'gap-2.5'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(video)}
        className={`relative w-full aspect-video overflow-hidden lv-surface border text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lv-accent)] lv-radius transition-colors ${
          isActive
            ? 'border-[var(--lv-accent)]'
            : 'lv-border group-hover:border-[var(--lv-text-muted)]'
        }`}
      >
        {!imgFailed && video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-900 text-zinc-300">
            <Film className="w-7 h-7 opacity-70" />
            <span className="text-xs text-center line-clamp-2 opacity-80">{video.title}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-80 pointer-events-none" />

        {/* Subtle play affordance on hover */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-none">
          <span className="w-11 h-11 rounded-full bg-black/75 text-white flex items-center justify-center backdrop-blur-sm">
            <Play className="w-5 h-5 fill-current ml-0.5" />
          </span>
        </div>

        {/* Duration stamp */}
        <div className="absolute bottom-2 right-2 flex items-center gap-2 pointer-events-none">
          {isOfflineSaved && (
            <span
              title="Available offline"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 text-emerald-400 text-[11px] font-medium"
            >
              <Download className="w-3 h-3" />
              Offline
            </span>
          )}
          {video.durationSeconds > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-black/85 text-white font-mono tabular-nums text-[11px] font-medium">
              {formatDuration(video.durationSeconds)}
            </span>
          )}
        </div>
      </button>

      <div className="flex flex-col gap-1 px-0.5">
        <button
          type="button"
          onClick={() => onSelect(video)}
          className="text-left focus-visible:outline-2 focus-visible:outline-[var(--lv-accent)] rounded"
        >
          <h3 className="text-[15px] font-semibold leading-snug line-clamp-2 lv-text group-hover:text-[var(--lv-accent)] transition-colors">
            {video.title}
          </h3>
        </button>

        {/* Unboxed clean metadata with typographic separators */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] lv-muted">
          <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
            {video.channelName}
            {video.channelVerified && (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 opacity-75" aria-label="Verified" />
            )}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatViews(video.viewsCount)}</span>
          <span aria-hidden="true">·</span>
          <span>{video.publishedText}</span>
        </div>
      </div>
    </article>
  );
}
