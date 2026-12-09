import {
  Compass,
  Download,
  Library,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DownloadsView } from './components/DownloadsView';
import { SettingsView } from './components/SettingsView';
import { SubscriptionsView } from './components/SubscriptionsView';
import { VideoCard } from './components/VideoCard';
import { VideoPlayerHost } from './components/VideoPlayerHost';
import { WatchDetailsPanel } from './components/WatchDetailsPanel';
import {
  clearAllOfflineDownloads,
  deleteOfflineDownload,
  downloadStreamToOfflineDb,
  getOfflineMediaBlob,
  getOfflineMediaBlobUrl,
  getStorageUsageEstimate,
  listOfflineDownloads,
} from './lib/offlineDb';
import {
  DEFAULT_PRIVACY_SETTINGS,
  loadPrivacySettings,
  loadSubscriptions,
  loadThemeConfig,
  loadWatchHistory,
  savePrivacySettings,
  saveSubscriptions,
  saveThemeConfig,
  saveWatchHistory,
  wipeAllLocalStorage,
} from './lib/storage';
import { applyThemeToDocument, DEFAULT_THEME_CONFIG } from './lib/themes';
import {
  AppView,
  ChannelSubscription,
  DownloadProgress,
  OfflineDownloadEntry,
  PrivacySettings,
  SponsorSegment,
  StreamFormat,
  ThemeConfig,
  VideoDetail,
  VideoSummary,
  WatchHistoryEntry,
} from './types';

const CATEGORIES: Array<{ id: VideoSummary['category']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'tech', label: 'Systems & Tech' },
  { id: 'science', label: 'Science' },
  { id: 'music', label: 'Music & Audio' },
  { id: 'documentary', label: 'Documentary' },
];

export default function App() {
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(() => loadThemeConfig());
  const [privacySettings, setPrivacySettings] = useState<PrivacySettings>(() =>
    loadPrivacySettings()
  );
  const [subscriptions, setSubscriptions] = useState<ChannelSubscription[]>(() =>
    loadSubscriptions()
  );
  const [history, setHistory] = useState<WatchHistoryEntry[]>(() => loadWatchHistory());

  const [activeView, setActiveView] = useState<AppView>('home');
  const [activeCategory, setActiveCategory] = useState<VideoSummary['category']>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState<string | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const [feedVideos, setFeedVideos] = useState<VideoSummary[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Active playback state
  const [activeVideo, setActiveVideo] = useState<VideoDetail | null>(null);
  const [activeFormat, setActiveFormat] = useState<StreamFormat | null>(null);
  const [activeStreamUrl, setActiveStreamUrl] = useState<string | null>(null);
  const [isAudioOnly, setIsAudioOnly] = useState(false);
  const [isOfflineSource, setIsOfflineSource] = useState(false);
  const [videoLoading, setVideoLoading] = useState(false);
  const [sponsorSegments, setSponsorSegments] = useState<SponsorSegment[]>([]);
  const [seekRequestSeconds, setSeekRequestSeconds] = useState<number | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);

  // Offline downloads state
  const [offlineDownloads, setOfflineDownloads] = useState<OfflineDownloadEntry[]>([]);
  const [activeDownloads, setActiveDownloads] = useState<Record<string, DownloadProgress>>({});
  const [storageUsage, setStorageUsage] = useState({ usedBytes: 0, quotaBytes: 0 });
  const downloadAbortMapRef = useRef<Map<string, AbortController>>(new Map());

  // Apply theme CSS variables on load & change
  useEffect(() => {
    applyThemeToDocument(themeConfig);
    saveThemeConfig(themeConfig);
  }, [themeConfig]);

  useEffect(() => {
    savePrivacySettings(privacySettings);
  }, [privacySettings]);

  useEffect(() => {
    saveSubscriptions(subscriptions);
  }, [subscriptions]);

  useEffect(() => {
    saveWatchHistory(history);
  }, [history]);

  const refreshOfflineLibrary = useCallback(async () => {
    try {
      const [items, usage] = await Promise.all([
        listOfflineDownloads(),
        getStorageUsageEstimate(),
      ]);
      setOfflineDownloads(items);
      setStorageUsage(usage);
    } catch {
      // IndexedDB unavailable in private browsing
    }
  }, []);

  useEffect(() => {
    refreshOfflineLibrary();
  }, [refreshOfflineLibrary]);

  const revokeActiveBlobUrl = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  // Load feed by category
  const fetchFeed = useCallback(
    async (category: VideoSummary['category']) => {
      setFeedLoading(true);
      setFeedError(null);
      setActiveSearchLabel(null);
      try {
        const params = new URLSearchParams({ category });
        const resp = await fetch(`/api/yt/feed?${params.toString()}`);
        if (!resp.ok) throw new Error('Unable to reach YouTube feed');
        const data = (await resp.json()) as { videos: VideoSummary[] };
        setFeedVideos(data.videos || []);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Failed to load feed');
      } finally {
        setFeedLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchFeed(activeCategory);
  }, [activeCategory, fetchFeed]);

  // Open a video in Watch View (automatically prefers offline Blob if already downloaded)
  const openVideo = useCallback(
    async (summary: VideoSummary) => {
      setActiveView('watch');
      setVideoLoading(true);
      setSponsorSegments([]);
      revokeActiveBlobUrl();

      try {
        // Check offline IndexedDB first for zero-network instant playback
        const offlineUrl = await getOfflineMediaBlobUrl(summary.id).catch(() => null);

        // Fetch SponsorBlock segments via SHA-256 prefix endpoint
        fetch(`/api/sponsorblock/${encodeURIComponent(summary.id)}`)
          .then((r) => (r.ok ? r.json() : { segments: [] }))
          .then((sb: { segments?: SponsorSegment[] }) => {
            setSponsorSegments(sb.segments || []);
          })
          .catch(() => setSponsorSegments([]));

        if (offlineUrl) {
          activeBlobUrlRef.current = offlineUrl;
          const offlineDetail: VideoDetail = {
            ...summary,
            description: summary.description || 'Playing directly from local IndexedDB offline vault.',
            formats: [],
            audioFormats: [],
            chapters: [],
            relatedVideos: feedVideos.filter((v) => v.id !== summary.id).slice(0, 6),
            sourceMode: 'offline-vault',
          };
          setActiveVideo(offlineDetail);
          setActiveFormat(null);
          setActiveStreamUrl(offlineUrl);
          setIsOfflineSource(true);
          setIsAudioOnly(false);
        } else {
          const resp = await fetch(`/api/yt/video/${encodeURIComponent(summary.id)}`);
          if (!resp.ok) throw new Error('Could not load YouTube video');
          const detail = (await resp.json()) as VideoDetail;

          const chosenFormat =
            detail.formats.find((f) => f.qualityLabel.includes('720')) ||
            detail.formats[0] ||
            detail.audioFormats[0] ||
            null;

          setActiveVideo(detail);
          setActiveFormat(chosenFormat);
          setActiveStreamUrl(
            chosenFormat ? `/api/yt/stream?ref=${encodeURIComponent(chosenFormat.ref)}` : null
          );
          setIsOfflineSource(false);
          setIsAudioOnly(Boolean(chosenFormat?.isAudioOnly));
        }

        if (!privacySettings.pauseWatchHistory) {
          setHistory((prev) => {
            const filtered = prev.filter((item) => item.video.id !== summary.id);
            return [
              { video: summary, watchedAt: Date.now(), progressSeconds: 0 },
              ...filtered,
            ].slice(0, 60);
          });
        }
      } catch {
        setActiveVideo({
          ...summary,
          description: 'Could not load YouTube video metadata.',
          formats: [],
          audioFormats: [],
          chapters: [],
          relatedVideos: feedVideos.filter((v) => v.id !== summary.id).slice(0, 6),
          sourceMode: 'nocookie-embed',
        });
        setActiveStreamUrl(null);
        setActiveFormat(null);
        setIsOfflineSource(false);
      } finally {
        setVideoLoading(false);
      }
    },
    [feedVideos, privacySettings.pauseWatchHistory, revokeActiveBlobUrl]
  );

  // Support opening clean ?v=<id> link directly
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialId = params.get('v');
    if (initialId) {
      openVideo({
        id: initialId,
        title: 'Loading YouTube video...',
        channelName: 'YouTube',
        channelId: `ch-${initialId}`,
        durationSeconds: 0,
        viewsCount: 0,
        publishedText: 'Shared link',
        thumbnailUrl: `/api/yt/thumb?id=${encodeURIComponent(initialId)}`,
        category: 'tech',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (!trimmed) {
      fetchFeed(activeCategory);
      return;
    }

    setActiveView('home');
    setMobileSearchOpen(false);
    setFeedLoading(true);
    setFeedError(null);
    setActiveSearchLabel(trimmed);

    try {
      const params = new URLSearchParams({ q: trimmed });
      const resp = await fetch(`/api/yt/search?${params.toString()}`);
      if (!resp.ok) throw new Error('Search request failed');
      const data = (await resp.json()) as {
        videos: VideoSummary[];
        directMatchId?: string;
      };
      setFeedVideos(data.videos || []);
      if (data.directMatchId && data.videos?.[0]) {
        openVideo(data.videos[0]);
      }
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setFeedLoading(false);
    }
  };

  const handleToggleAudioOnly = useCallback(() => {
    if (!activeVideo) return;
    if (isOfflineSource) {
      setIsAudioOnly((prev) => !prev);
      return;
    }
    if (!isAudioOnly) {
      const audioFmt = activeVideo.audioFormats[0];
      if (audioFmt) {
        setActiveFormat(audioFmt);
        setActiveStreamUrl(`/api/yt/stream?ref=${encodeURIComponent(audioFmt.ref)}`);
      }
      setIsAudioOnly(true);
    } else {
      const vidFmt =
        activeVideo.formats.find((f) => f.qualityLabel.includes('720')) ||
        activeVideo.formats[0];
      if (vidFmt) {
        setActiveFormat(vidFmt);
        setActiveStreamUrl(`/api/yt/stream?ref=${encodeURIComponent(vidFmt.ref)}`);
      }
      setIsAudioOnly(false);
    }
  }, [activeVideo, isAudioOnly, isOfflineSource]);

  const handleSelectFormat = useCallback((fmt: StreamFormat) => {
    setActiveFormat(fmt);
    setActiveStreamUrl(`/api/yt/stream?ref=${encodeURIComponent(fmt.ref)}`);
    setIsAudioOnly(fmt.isAudioOnly);
  }, []);

  const handleStartOfflineDownload = useCallback(
    async (format: StreamFormat) => {
      if (!activeVideo) return;
      const vid = activeVideo;
      if (activeDownloads[vid.id]) return;

      const controller = new AbortController();
      downloadAbortMapRef.current.set(vid.id, controller);

      setActiveDownloads((prev) => ({
        ...prev,
        [vid.id]: {
          videoId: vid.id,
          receivedBytes: 0,
          totalBytes: format.filesizeBytes || 0,
          percent: 1,
          status: 'downloading',
        },
      }));

      try {
        await downloadStreamToOfflineDb({
          video: vid,
          streamRef: format.ref,
          qualityLabel: format.qualityLabel,
          mimeType: format.mimeType,
          isAudioOnly: format.isAudioOnly,
          signal: controller.signal,
          onProgress: (receivedBytes, totalBytes, percent) => {
            setActiveDownloads((prev) => ({
              ...prev,
              [vid.id]: {
                videoId: vid.id,
                receivedBytes,
                totalBytes,
                percent,
                status: percent >= 99 ? 'saving' : 'downloading',
              },
            }));
          },
        });
        await refreshOfflineLibrary();
      } catch {
        // Cancelled or failed silently without polluting UI
      } finally {
        downloadAbortMapRef.current.delete(vid.id);
        setActiveDownloads((prev) => {
          const copy = { ...prev };
          delete copy[vid.id];
          return copy;
        });
      }
    },
    [activeDownloads, activeVideo, refreshOfflineLibrary]
  );

  const handleCancelActiveDownload = useCallback((videoId: string) => {
    downloadAbortMapRef.current.get(videoId)?.abort();
  }, []);

  const handleDeleteOfflineDownload = useCallback(
    async (videoId: string) => {
      await deleteOfflineDownload(videoId);
      await refreshOfflineLibrary();
    },
    [refreshOfflineLibrary]
  );

  const handlePlayOfflineEntry = useCallback(
    async (entry: OfflineDownloadEntry) => {
      await openVideo(entry.video);
    },
    [openVideo]
  );

  const handleExportDownload = useCallback(async (entry: OfflineDownloadEntry) => {
    const blob = await getOfflineMediaBlob(entry.id);
    if (!blob) return;
    const ext = entry.isAudioOnly ? 'm4a' : 'mp4';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${entry.video.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const offlineIds = useMemo(
    () => new Set(offlineDownloads.map((d) => d.id)),
    [offlineDownloads]
  );

  const isSubscribedToActive = useMemo(() => {
    if (!activeVideo) return false;
    return subscriptions.some((s) => s.channelId === activeVideo.channelId);
  }, [activeVideo, subscriptions]);

  const handleToggleSubscribeActive = useCallback(() => {
    if (!activeVideo) return;
    setSubscriptions((prev) => {
      const exists = prev.some((s) => s.channelId === activeVideo.channelId);
      if (exists) {
        return prev.filter((s) => s.channelId !== activeVideo.channelId);
      }
      return [
        {
          channelId: activeVideo.channelId,
          channelName: activeVideo.channelName,
          subscribedAt: Date.now(),
        },
        ...prev,
      ];
    });
  }, [activeVideo]);

  const handleImportData = useCallback((jsonText: string): boolean => {
    try {
      const parsed = JSON.parse(jsonText) as {
        theme?: ThemeConfig;
        privacy?: PrivacySettings;
        subscriptions?: ChannelSubscription[];
        history?: WatchHistoryEntry[];
      };
      if (parsed.theme) setThemeConfig({ ...DEFAULT_THEME_CONFIG, ...parsed.theme });
      if (parsed.privacy)
        setPrivacySettings({ ...DEFAULT_PRIVACY_SETTINGS, ...parsed.privacy });
      if (Array.isArray(parsed.subscriptions)) setSubscriptions(parsed.subscriptions);
      if (Array.isArray(parsed.history)) setHistory(parsed.history);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleWipeAllData = useCallback(async () => {
    wipeAllLocalStorage();
    await clearAllOfflineDownloads();
    setThemeConfig(DEFAULT_THEME_CONFIG);
    setPrivacySettings(DEFAULT_PRIVACY_SETTINGS);
    setSubscriptions([]);
    setHistory([]);
    await refreshOfflineLibrary();
  }, [refreshOfflineLibrary]);

  const navItems: Array<{ id: AppView; label: string; mobileLabel: string }> = [
    { id: 'home', label: 'Discover', mobileLabel: 'Discover' },
    { id: 'subscriptions', label: 'Subscriptions', mobileLabel: 'Library' },
    { id: 'downloads', label: 'Downloads', mobileLabel: 'Offline' },
    { id: 'settings', label: 'Settings', mobileLabel: 'Settings' },
  ];

  return (
    <div className="min-h-screen lv-canvas lv-text flex flex-col">
      {/* 3-Zone Top Bar Contract (Desktop & Tablet) + Compact Mobile Header */}
      <header className="sticky top-0 z-30 h-12 lg:h-16 border-b lv-border lv-surface/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto h-full px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Single-element Wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              if (activeSearchLabel) fetchFeed(activeCategory);
            }}
            className="font-display text-lg lg:text-xl font-bold tracking-tight lv-text whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--lv-accent)] rounded"
          >
            LibreView
          </button>

          {/* Zone 2: Clean single-line nav links (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'lv-text border-[var(--lv-accent)]'
                      : 'lv-muted border-transparent hover:lv-text'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Search / URL Resolver */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex items-center flex-1 max-w-md justify-end gap-2 shrink-0"
          >
            <div className="relative flex-1 max-w-xs">
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search or paste video URL..."
                aria-label="Search videos or paste YouTube URL"
                className="w-full h-9 pl-3 pr-8 text-sm lv-elevated border lv-border lv-radius-sm lv-text placeholder:lv-muted focus:outline-none focus:border-[var(--lv-accent)]"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    if (activeSearchLabel) fetchFeed(activeCategory);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 lv-muted hover:lv-text"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-9 px-4 text-xs font-semibold lv-accent-bg lv-radius-sm whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              Search
            </button>
          </form>

          {/* Mobile Search Toggle */}
          <div className="flex md:hidden items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((p) => !p)}
              aria-label="Toggle search"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center lv-text rounded-lg"
            >
              {mobileSearchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Expandable Search Drawer */}
      {mobileSearchOpen && (
        <div className="md:hidden border-b lv-border lv-surface px-4 py-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <input
              type="search"
              autoFocus
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search or paste YouTube URL..."
              className="flex-1 min-h-[44px] px-3 text-sm lv-elevated border lv-border lv-radius-sm lv-text focus:outline-none focus:border-[var(--lv-accent)]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 text-xs font-semibold lv-accent-bg lv-radius-sm whitespace-nowrap"
            >
              Go
            </button>
          </form>
        </div>
      )}

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 lg:px-6 pt-5 pb-24 lg:pb-12">
        {/* Persistent Video Player Host (stays mounted across view changes for seamless Background Playback & PiP) */}
        {activeVideo && (
          <div className={activeView === 'watch' ? 'block' : ''}>
            <VideoPlayerHost
              video={activeVideo}
              streamUrl={activeStreamUrl}
              activeFormat={activeFormat}
              isWatchView={activeView === 'watch'}
              isAudioOnly={isAudioOnly}
              isOfflineSource={isOfflineSource}
              sponsorSegments={sponsorSegments}
              privacySettings={privacySettings}
              onToggleAudioOnly={handleToggleAudioOnly}
              onSelectFormat={handleSelectFormat}
              onExpandToWatch={() => setActiveView('watch')}
              onClosePlayer={() => {
                revokeActiveBlobUrl();
                setActiveVideo(null);
                setActiveStreamUrl(null);
                if (activeView === 'watch') setActiveView('home');
              }}
              seekRequestSeconds={seekRequestSeconds}
              onClearSeekRequest={() => setSeekRequestSeconds(null)}
            />
          </div>
        )}

        {/* WATCH VIEW DETAILS */}
        {activeView === 'watch' && activeVideo && (
          <div className="mt-2">
            {videoLoading && (
              <p className="text-xs lv-muted py-2">Loading YouTube video...</p>
            )}
            <WatchDetailsPanel
              video={activeVideo}
              activeFormat={activeFormat}
              sponsorSegments={sponsorSegments}
              isSubscribed={isSubscribedToActive}
              isOfflineSaved={offlineIds.has(activeVideo.id)}
              isOfflineSource={isOfflineSource}
              isAudioOnly={isAudioOnly}
              downloadProgress={activeDownloads[activeVideo.id]}
              offlineIds={offlineIds}
              onToggleSubscribe={handleToggleSubscribeActive}
              onStartOfflineDownload={handleStartOfflineDownload}
              onDeleteOfflineDownload={() => handleDeleteOfflineDownload(activeVideo.id)}
              onToggleAudioOnly={handleToggleAudioOnly}
              onSeekTo={(sec) => setSeekRequestSeconds(sec)}
              onSelectRelated={openVideo}
            />
          </div>
        )}

        {/* DISCOVER / HOME VIEW */}
        {activeView === 'home' && (
          <div className="flex flex-col gap-6">
            {/* Workspace Toolbar: Category Tabs & Privacy Guarantee Line */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {CATEGORIES.map((cat) => {
                  const selected = activeCategory === cat.id && !activeSearchLabel;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActiveCategory(cat.id);
                        if (activeSearchLabel) fetchFeed(cat.id);
                      }}
                      className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold lv-radius-sm whitespace-nowrap shrink-0 transition-colors border ${
                        selected
                          ? 'lv-accent-bg border-transparent'
                          : 'lv-surface lv-border lv-muted hover:lv-text'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between md:justify-end gap-4 text-xs lv-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  YouTube Direct · Zero Google tracking
                </span>
                <button
                  type="button"
                  onClick={() => setActiveView('settings')}
                  className="inline-flex items-center gap-1.5 font-medium lv-text hover:lv-accent-text whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Themes & Rules
                </button>
              </div>
            </div>

            {activeSearchLabel && (
              <div className="flex items-center justify-between gap-4 pb-3 border-b lv-border">
                <h1 className="text-lg font-semibold lv-text">
                  Results for &ldquo;{activeSearchLabel}&rdquo;
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    fetchFeed(activeCategory);
                  }}
                  className="text-xs font-medium lv-accent-text hover:underline"
                >
                  Reset feed
                </button>
              </div>
            )}

            {/* Video Grid */}
            {feedLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex flex-col gap-2.5 animate-pulse">
                    <div className="w-full aspect-video lv-elevated lv-radius" />
                    <div className="h-4 w-5/6 lv-elevated rounded" />
                    <div className="h-3 w-1/2 lv-elevated rounded" />
                  </div>
                ))}
              </div>
            ) : feedError ? (
              <div className="lv-surface border lv-border lv-radius p-8 text-center flex flex-col items-center gap-3">
                <p className="text-sm font-medium lv-text">{feedError}</p>
                <button
                  type="button"
                  onClick={() => fetchFeed(activeCategory)}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold lv-accent-bg lv-radius-sm"
                >
                  Retry
                </button>
              </div>
            ) : feedVideos.length === 0 ? (
              <div className="lv-surface border lv-border lv-radius p-8 text-center flex flex-col items-center gap-3">
                <p className="text-sm font-semibold lv-text">No matching videos found</p>
                <p className="text-xs lv-muted">
                  Try another keyword or paste a direct YouTube video link.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-7">
                {feedVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    isOfflineSaved={offlineIds.has(video.id)}
                    isActive={activeVideo?.id === video.id}
                    onSelect={openVideo}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBSCRIPTIONS & HISTORY VIEW */}
        {activeView === 'subscriptions' && (
          <SubscriptionsView
            subscriptions={subscriptions}
            history={history}
            feedVideos={feedVideos}
            offlineIds={offlineIds}
            pauseHistory={privacySettings.pauseWatchHistory}
            onUnsubscribe={(channelId) =>
              setSubscriptions((prev) => prev.filter((s) => s.channelId !== channelId))
            }
            onSelectVideo={openVideo}
            onClearHistory={() => setHistory([])}
            onTogglePauseHistory={() =>
              setPrivacySettings((p) => ({ ...p, pauseWatchHistory: !p.pauseWatchHistory }))
            }
            onBrowseDiscover={() => setActiveView('home')}
          />
        )}

        {/* OFFLINE DOWNLOADS VIEW */}
        {activeView === 'downloads' && (
          <DownloadsView
            downloads={offlineDownloads}
            activeDownloads={activeDownloads}
            storageUsage={storageUsage}
            onPlayOffline={handlePlayOfflineEntry}
            onDeleteDownload={handleDeleteOfflineDownload}
            onExportDownload={handleExportDownload}
            onCancelActiveDownload={handleCancelActiveDownload}
            onBrowseDiscover={() => setActiveView('home')}
          />
        )}

        {/* SETTINGS VIEW */}
        {activeView === 'settings' && (
          <SettingsView
            themeConfig={themeConfig}
            privacySettings={privacySettings}
            onChangeTheme={setThemeConfig}
            onChangePrivacy={setPrivacySettings}
            onImportData={handleImportData}
            onClearOfflineCache={async () => {
              await clearAllOfflineDownloads();
              await refreshOfflineLibrary();
            }}
            onWipeAllData={handleWipeAllData}
          />
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Navigation Bar (54px + safe area) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[54px] pb-safe border-t lv-border lv-surface/95 backdrop-blur-md grid grid-cols-4 items-center"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          const Icon =
            item.id === 'home'
              ? Compass
              : item.id === 'subscriptions'
              ? Library
              : item.id === 'downloads'
              ? Download
              : Settings;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'lv-accent-text' : 'lv-muted'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
