import { BellOff, History, Trash2, Users } from 'lucide-react';
import { ChannelSubscription, VideoSummary, WatchHistoryEntry } from '../types';
import { VideoCard } from './VideoCard';

interface SubscriptionsViewProps {
  subscriptions: ChannelSubscription[];
  history: WatchHistoryEntry[];
  feedVideos: VideoSummary[];
  offlineIds: Set<string>;
  pauseHistory: boolean;
  onUnsubscribe: (channelId: string) => void;
  onSelectVideo: (video: VideoSummary) => void;
  onClearHistory: () => void;
  onTogglePauseHistory: () => void;
  onBrowseDiscover: () => void;
}

export function SubscriptionsView({
  subscriptions,
  history,
  feedVideos,
  offlineIds,
  pauseHistory,
  onUnsubscribe,
  onSelectVideo,
  onClearHistory,
  onTogglePauseHistory,
  onBrowseDiscover,
}: SubscriptionsViewProps) {
  const subscribedIds = new Set(subscriptions.map((s) => s.channelId));
  const subFeed = feedVideos.filter((v) => subscribedIds.has(v.channelId));

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-8">
      {/* Local Subscriptions */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b lv-border">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold lv-text">Local Subscriptions</h1>
            <p className="text-sm lv-muted mt-1">
              Stored strictly in your browser with zero Google account sign-in or server sync.
            </p>
          </div>
          <span className="text-xs lv-muted font-mono tabular-nums">
            {subscriptions.length} channels followed
          </span>
        </div>

        {subscriptions.length === 0 ? (
          <div className="lv-surface border lv-border lv-radius p-8 flex flex-col items-center text-center gap-3">
            <Users className="w-7 h-7 lv-muted" />
            <h2 className="text-base font-semibold lv-text">No channels followed yet</h2>
            <p className="text-sm lv-muted max-w-md">
              Subscribe to any creator on their watch page. Your subscription list never leaves your device.
            </p>
            <button
              type="button"
              onClick={onBrowseDiscover}
              className="mt-1 min-h-[40px] px-4 py-2 text-xs font-semibold lv-accent-bg lv-radius-sm"
            >
              Discover Channels
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subscriptions.map((sub) => (
              <div
                key={sub.channelId}
                className="lv-surface border lv-border lv-radius p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full lv-elevated flex items-center justify-center font-display font-bold text-sm lv-text shrink-0">
                    {sub.channelName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold lv-text truncate">{sub.channelName}</p>
                    <p className="text-xs lv-muted">Local feed active</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUnsubscribe(sub.channelId)}
                  aria-label={`Unsubscribe from ${sub.channelName}`}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg lv-muted hover:text-red-400 hover:lv-elevated transition-colors"
                >
                  <BellOff className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {subFeed.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
            {subFeed.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                isOfflineSaved={offlineIds.has(video.id)}
                onSelect={onSelectVideo}
              />
            ))}
          </div>
        )}
      </section>

      {/* Local Watch History */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b lv-border">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 lv-muted" />
            <h2 className="text-lg font-semibold lv-text">Local Watch History</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePauseHistory}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium lv-surface border lv-border lv-radius-sm lv-text hover:lv-elevated transition-colors"
            >
              {pauseHistory ? 'Resume History' : 'Pause History'}
            </button>
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium lv-surface border lv-border lv-radius-sm text-red-400 hover:lv-elevated transition-colors inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear History
              </button>
            )}
          </div>
        </div>

        {history.length === 0 ? (
          <p className="text-sm lv-muted">
            {pauseHistory
              ? 'Watch history is paused. Videos you watch will not be recorded locally.'
              : 'Your local watch history is empty.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {history.map((item) => (
              <VideoCard
                key={`${item.video.id}-${item.watchedAt}`}
                video={item.video}
                isOfflineSaved={offlineIds.has(item.video.id)}
                onSelect={onSelectVideo}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
