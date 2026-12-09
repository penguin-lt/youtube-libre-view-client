import { Download, FileDown, HardDrive, Play, Trash2, WifiOff } from 'lucide-react';
import { formatBytes, formatDuration } from '../lib/format';
import { DownloadProgress, OfflineDownloadEntry, VideoSummary } from '../types';

interface DownloadsViewProps {
  downloads: OfflineDownloadEntry[];
  activeDownloads: Record<string, DownloadProgress>;
  storageUsage: { usedBytes: number; quotaBytes: number };
  onPlayOffline: (entry: OfflineDownloadEntry) => void;
  onDeleteDownload: (videoId: string) => void;
  onExportDownload: (entry: OfflineDownloadEntry) => void;
  onCancelActiveDownload: (videoId: string) => void;
  onBrowseDiscover: () => void;
}

export function DownloadsView({
  downloads,
  activeDownloads,
  storageUsage,
  onPlayOffline,
  onDeleteDownload,
  onExportDownload,
  onCancelActiveDownload,
  onBrowseDiscover,
}: DownloadsViewProps) {
  const activeList = Object.values(activeDownloads) as DownloadProgress[];
  const totalSavedBytes = downloads.reduce((acc, d) => acc + (d.sizeBytes || 0), 0);

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b lv-border">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold lv-text">Offline Vault</h1>
          <p className="text-sm lv-muted mt-1">
            Media cached inside your browser&apos;s private IndexedDB storage for ad-free offline playback.
          </p>
        </div>

        <div className="flex items-center gap-3 lv-surface border lv-border lv-radius-sm px-4 py-2.5 text-xs">
          <HardDrive className="w-4 h-4 lv-muted shrink-0" />
          <div className="font-mono tabular-nums">
            <span className="font-semibold lv-text">{formatBytes(totalSavedBytes)}</span>
            <span className="lv-muted">
              {' '}
              saved · {downloads.length} {downloads.length === 1 ? 'item' : 'items'}
              {storageUsage.quotaBytes > 0
                ? ` (${formatBytes(storageUsage.quotaBytes)} browser quota)`
                : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Active Downloads */}
      {activeList.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold lv-text">Active Transfers</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeList.map((dl) => (
              <div
                key={dl.videoId}
                className="lv-surface border lv-border lv-radius p-4 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium lv-text truncate">
                    Video {dl.videoId}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono tabular-nums lv-muted">
                      {formatBytes(dl.receivedBytes)}
                      {dl.totalBytes > 0 ? ` / ${formatBytes(dl.totalBytes)}` : ''} · {dl.percent}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onCancelActiveDownload(dl.videoId)}
                      className="text-red-400 hover:underline font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-150"
                    style={{ width: `${dl.percent}%`, backgroundColor: 'var(--lv-accent)' }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Downloaded Items */}
      {downloads.length === 0 ? (
        <div className="lv-surface border lv-border lv-radius p-10 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-12 h-12 rounded-full lv-elevated flex items-center justify-center">
            <WifiOff className="w-5 h-5 lv-muted" />
          </div>
          <h2 className="text-base font-semibold lv-text">No offline media saved yet</h2>
          <p className="text-sm lv-muted max-w-md">
            Open any video and click Save Offline to store the stream directly on this device for flights, commutes, or offline viewing.
          </p>
          <button
            type="button"
            onClick={onBrowseDiscover}
            className="mt-2 min-h-[42px] px-5 py-2 text-xs font-semibold lv-accent-bg lv-radius-sm transition-opacity hover:opacity-90"
          >
            Browse Videos
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {downloads.map((entry) => (
            <article
              key={entry.id}
              className="lv-surface border lv-border lv-radius overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => onPlayOffline(entry)}
                className="relative aspect-video w-full bg-zinc-900 overflow-hidden group text-left"
              >
                <img
                  src={entry.video.thumbnailUrl}
                  alt={entry.video.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="w-11 h-11 rounded-full bg-black/80 text-white flex items-center justify-center">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </span>
                </div>
                <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 text-white font-mono tabular-nums text-[11px]">
                  {formatDuration(entry.video.durationSeconds)}
                </span>
              </button>

              <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
                <div>
                  <h3 className="text-sm font-semibold lv-text line-clamp-2">
                    {entry.video.title}
                  </h3>
                  <p className="text-xs lv-muted mt-1">
                    {entry.video.channelName} · {entry.qualityLabel} ·{' '}
                    <span className="font-mono tabular-nums">{formatBytes(entry.sizeBytes)}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t lv-border">
                  <button
                    type="button"
                    onClick={() => onPlayOffline(entry)}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold lv-accent-bg lv-radius-sm inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play Offline
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onExportDownload(entry)}
                      title="Save file to device"
                      aria-label="Export file to device"
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg lv-muted hover:lv-text hover:lv-elevated transition-colors"
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDownload(entry.id)}
                      title="Delete offline copy"
                      aria-label="Delete offline copy"
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg lv-muted hover:text-red-400 hover:lv-elevated transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
