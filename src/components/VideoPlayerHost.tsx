import {
  FastForward,
  Headphones,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration, SPONSOR_CATEGORY_META } from '../lib/format';
import {
  PrivacySettings,
  SponsorSegment,
  StreamFormat,
  VideoDetail,
} from '../types';

interface VideoPlayerHostProps {
  video: VideoDetail;
  streamUrl: string | null;
  activeFormat: StreamFormat | null;
  isWatchView: boolean;
  isAudioOnly: boolean;
  isOfflineSource: boolean;
  sponsorSegments: SponsorSegment[];
  privacySettings: PrivacySettings;
  onToggleAudioOnly: () => void;
  onSelectFormat: (format: StreamFormat) => void;
  onExpandToWatch: () => void;
  onClosePlayer: () => void;
  onProgressUpdate?: (seconds: number) => void;
  seekRequestSeconds?: number | null;
  onClearSeekRequest?: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function VideoPlayerHost({
  video,
  streamUrl,
  activeFormat,
  isWatchView,
  isAudioOnly,
  isOfflineSource,
  sponsorSegments,
  privacySettings,
  onToggleAudioOnly,
  onSelectFormat,
  onExpandToWatch,
  onClosePlayer,
  onProgressUpdate,
  seekRequestSeconds,
  onClearSeekRequest,
}: VideoPlayerHostProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastSkippedIdRef = useRef<string | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const useEmbedMode = !streamUrl;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSeconds || 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNativePip, setIsNativePip] = useState(false);
  const [isFloatingPip, setIsFloatingPip] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [skipNotice, setSkipNotice] = useState<{
    segment: SponsorSegment;
    undoTo: number;
  } | null>(null);
  const [manualPromptSegment, setManualPromptSegment] = useState<SponsorSegment | null>(null);
  const [bypassedSegmentIds, setBypassedSegmentIds] = useState<Record<string, boolean>>({});

  // Reset per-video state on video change
  useEffect(() => {
    setCurrentTime(0);
    setDuration(video.durationSeconds || 0);
    setSkipNotice(null);
    setManualPromptSegment(null);
    setBypassedSegmentIds({});
    setMediaError(null);
    lastSkippedIdRef.current = null;
  }, [video.id, video.durationSeconds]);

  const sendEmbedCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube-nocookie.com'
    );
  }, []);

  const seekAbsolute = useCallback(
    (seconds: number) => {
      if (useEmbedMode) {
        sendEmbedCommand('seekTo', [seconds, true]);
        setCurrentTime(seconds);
      } else if (videoRef.current) {
        videoRef.current.currentTime = seconds;
        setCurrentTime(seconds);
      }
    },
    [sendEmbedCommand, useEmbedMode]
  );

  // Apply external seek requests (chapters / segment clicks)
  useEffect(() => {
    if (seekRequestSeconds === null || seekRequestSeconds === undefined) return;
    seekAbsolute(seekRequestSeconds);
    onClearSeekRequest?.();
  }, [seekRequestSeconds, seekAbsolute, onClearSeekRequest]);

  // Preserve timestamp smoothly when switching quality or audio-only stream
  const pendingResumeTimeRef = useRef<number | null>(null);
  const handleStreamSwitch = useCallback(
    (fmt: StreamFormat) => {
      if (videoRef.current) {
        pendingResumeTimeRef.current = videoRef.current.currentTime;
      }
      onSelectFormat(fmt);
    },
    [onSelectFormat]
  );

  // Register OS-level Media Session API for seamless Background Playback
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const el = videoRef.current;

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: video.title,
        artist: video.channelName,
        album: 'LibreView Private Stream',
        artwork: video.thumbnailUrl
          ? [{ src: video.thumbnailUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });

      navigator.mediaSession.setActionHandler('play', () => {
        el?.play().catch(() => undefined);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        el?.pause();
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        if (!el) return;
        el.currentTime = Math.max(0, el.currentTime - (details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        if (!el) return;
        el.currentTime = Math.min(el.duration || 0, el.currentTime + (details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (!el || details.seekTime === undefined) return;
        el.currentTime = details.seekTime;
      });
    } catch {
      // Some browsers restrict certain MediaSession handlers
    }

    return () => {
      try {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
      } catch {
        // ignore
      }
    };
  }, [video.id, video.title, video.channelName, video.thumbnailUrl]);

  const togglePlay = useCallback(() => {
    if (useEmbedMode) {
      if (isPlaying) {
        sendEmbedCommand('pauseVideo');
        setIsPlaying(false);
      } else {
        sendEmbedCommand('playVideo');
        setIsPlaying(true);
      }
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, [isPlaying, sendEmbedCommand, useEmbedMode]);

  const seekBy = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(duration || video.durationSeconds || 0, currentTime + delta));
      seekAbsolute(next);
    },
    [currentTime, duration, seekAbsolute, video.durationSeconds]
  );

  const toggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  }, []);

  const togglePictureInPicture = useCallback(async () => {
    if (useEmbedMode) {
      setIsFloatingPip((prev) => !prev);
      return;
    }
    const el = videoRef.current;
    if (!el) return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsNativePip(false);
        return;
      }
      if (document.pictureInPictureEnabled && !isAudioOnly && el.readyState >= 1) {
        await el.requestPictureInPicture();
        setIsNativePip(true);
        setIsFloatingPip(false);
        return;
      }
    } catch {
      // Fallback gracefully to in-app floating PiP window
    }
    setIsFloatingPip((prev) => !prev);
  }, [isAudioOnly, useEmbedMode]);

  const toggleFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    try {
      if (!document.fullscreenElement) {
        await stage.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if iframe blocks fullscreen
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);

    const el = videoRef.current;
    const onLeavePip = () => setIsNativePip(false);
    el?.addEventListener('leavepictureinpicture', onLeavePip);

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      el?.removeEventListener('leavepictureinpicture', onLeavePip);
    };
  }, []);

  // Keyboard shortcuts when Watch View is active
  useEffect(() => {
    if (!isWatchView) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'j' || e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key.toLowerCase() === 'l' || e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePictureInPicture();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWatchView, togglePlay, seekBy, toggleMute, togglePictureInPicture, toggleFullscreen]);

  // Auto-hide controls on idle mouse in watch view
  const bumpControls = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    if (isPlaying) {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 2800);
    }
  }, [isPlaying]);

  const evaluateSponsorBlock = useCallback(
    (now: number) => {
      setCurrentTime(now);
      onProgressUpdate?.(now);

      if (!privacySettings.sponsorBlockEnabled || sponsorSegments.length === 0) {
        setManualPromptSegment(null);
        return;
      }

      let foundManual: SponsorSegment | null = null;
      for (const seg of sponsorSegments) {
        const [start, end] = seg.segment;
        if (now >= start && now < end - 0.35 && !bypassedSegmentIds[seg.UUID]) {
          const mode = privacySettings.sponsorCategoryModes[seg.category] || 'off';
          if (mode === 'auto') {
            if (lastSkippedIdRef.current !== seg.UUID) {
              lastSkippedIdRef.current = seg.UUID;
              const prevTime = now;
              seekAbsolute(end);
              setSkipNotice({ segment: seg, undoTo: prevTime });
              window.setTimeout(() => {
                setSkipNotice((cur) => (cur?.segment.UUID === seg.UUID ? null : cur));
              }, 4500);
            }
            break;
          } else if (mode === 'manual') {
            foundManual = seg;
            break;
          }
        }
      }
      setManualPromptSegment(foundManual);
    },
    [bypassedSegmentIds, onProgressUpdate, privacySettings, seekAbsolute, sponsorSegments]
  );

  // Listen to YouTube No-Cookie Embed postMessage playback updates for SponsorBlock
  useEffect(() => {
    if (!useEmbedMode) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube-nocookie.com') return;
      if (typeof event.data !== 'string') return;
      try {
        const payload = JSON.parse(event.data) as {
          event?: string;
          info?: { currentTime?: number; duration?: number; playerState?: number };
        };
        if (payload.info) {
          if (typeof payload.info.duration === 'number' && payload.info.duration > 0) {
            setDuration(payload.info.duration);
          }
          if (typeof payload.info.playerState === 'number') {
            setIsPlaying(payload.info.playerState === 1);
          }
          if (typeof payload.info.currentTime === 'number') {
            evaluateSponsorBlock(payload.info.currentTime);
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [evaluateSponsorBlock, useEmbedMode]);

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    evaluateSponsorBlock(el.currentTime);
  };

  const handleUndoSkip = () => {
    if (!skipNotice) return;
    setBypassedSegmentIds((prev) => ({ ...prev, [skipNotice.segment.UUID]: true }));
    seekAbsolute(skipNotice.undoTo);
    setSkipNotice(null);
  };

  const handleManualSkip = () => {
    if (!manualPromptSegment) return;
    seekAbsolute(manualPromptSegment.segment[1]);
    setManualPromptSegment(null);
  };

  const effectiveDuration = duration > 0 ? duration : video.durationSeconds || 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  const visibleSegments = useMemo(() => {
    if (!privacySettings.sponsorBlockEnabled) return [];
    return sponsorSegments.filter(
      (s) => (privacySettings.sponsorCategoryModes[s.category] || 'off') !== 'off'
    );
  }, [privacySettings, sponsorSegments]);

  const allFormats = useMemo(
    () => [...video.formats, ...video.audioFormats],
    [video.formats, video.audioFormats]
  );

  // Container positioning: either inline in Watch View, or docked Floating/Background Mini-Player
  const outerContainerClass = isWatchView
    ? 'w-full'
    : isFloatingPip
    ? 'fixed bottom-20 lg:bottom-6 right-4 z-50 w-[300px] sm:w-[360px] shadow-2xl border lv-border lv-surface lv-radius overflow-hidden'
    : 'fixed bottom-[54px] lg:bottom-4 left-0 right-0 lg:left-auto lg:right-5 lg:w-[400px] z-40 border-t lg:border lv-border lv-surface lg:lv-radius shadow-xl overflow-hidden';

  return (
    <div className={outerContainerClass}>
      {/* Single persistent video stage */}
      <div
        ref={stageRef}
        onMouseMove={bumpControls}
        className={`relative bg-black select-none overflow-hidden ${
          isWatchView
            ? 'w-full aspect-video lv-radius border lv-border'
            : isFloatingPip
            ? 'w-full aspect-video'
            : 'flex items-center gap-3 px-3 py-2 lg:p-2.5'
        }`}
      >
        {/* Direct YouTube HTML5 video OR YouTube No-Cookie Embed */}
        {useEmbedMode ? (
          <iframe
            ref={iframeRef}
            title={video.title}
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
              video.id
            )}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(
              window.location.origin
            )}&widget_referrer=${encodeURIComponent(window.location.origin)}`}
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            onLoad={() => {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening', id: video.id }),
                'https://www.youtube-nocookie.com'
              );
            }}
            className={
              isWatchView
                ? `w-full h-full border-0 ${isAudioOnly ? 'opacity-0' : 'opacity-100'}`
                : isFloatingPip
                ? `w-full h-full border-0 ${isAudioOnly ? 'opacity-0' : 'opacity-100'}`
                : 'w-20 h-11 rounded shrink-0 bg-zinc-900 border-0'
            }
          />
        ) : (
          <video
            ref={videoRef}
            src={streamUrl || undefined}
            poster={video.thumbnailUrl}
            playsInline
            autoPlay
            preload="metadata"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => {
              setIsBuffering(false);
              setMediaError(null);
            }}
            onLoadedMetadata={() => {
              const el = videoRef.current;
              if (!el) return;
              if (el.duration && Number.isFinite(el.duration)) {
                setDuration(el.duration);
              }
              if (pendingResumeTimeRef.current !== null) {
                el.currentTime = pendingResumeTimeRef.current;
                pendingResumeTimeRef.current = null;
              }
            }}
            onTimeUpdate={handleTimeUpdate}
            onError={() => {
              if (streamUrl) {
                setMediaError('Direct stream could not be decoded.');
              }
              setIsBuffering(false);
            }}
            onClick={isWatchView ? togglePlay : undefined}
            className={
              isWatchView
                ? `w-full h-full object-contain ${isAudioOnly ? 'opacity-0' : 'opacity-100'}`
                : isFloatingPip
                ? `w-full h-full object-cover ${isAudioOnly ? 'opacity-0' : 'opacity-100'}`
                : 'w-20 h-11 rounded object-cover shrink-0 bg-zinc-900 cursor-pointer'
            }
          />
        )}

        {/* Audio-only Background Mode Visual Cover inside Watch Stage */}
        {(isWatchView || isFloatingPip) && isAudioOnly && (
          <div
            onClick={togglePlay}
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-950 text-white cursor-pointer"
          >
            <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center border border-white/15">
              <Headphones className="w-7 h-7" />
            </div>
            <div className="text-center max-w-md">
              <p className="text-sm font-semibold line-clamp-1">{video.title}</p>
              <p className="text-xs text-zinc-400 mt-1">
                Audio-only background playback active · Zero ads
              </p>
            </div>
          </div>
        )}

        {/* Direct stream error fallback notice */}
        {(isWatchView || isFloatingPip) && !useEmbedMode && mediaError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 bg-black/80 text-white text-center">
            <ShieldCheck className="w-8 h-8 text-emerald-400" />
            <p className="text-sm font-semibold max-w-md">{mediaError}</p>
          </div>
        )}

        {/* SponsorBlock Auto-Skip Toast with Undo */}
        {isWatchView && skipNotice && (
          <div className="absolute top-3 left-3 z-20 flex items-center gap-3 px-3 py-2 rounded-lg bg-black/85 text-white text-xs border border-white/15 backdrop-blur-md">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  SPONSOR_CATEGORY_META[skipNotice.segment.category]?.color || '#22C55E',
              }}
            />
            <span>
              Skipped{' '}
              <strong>
                {SPONSOR_CATEGORY_META[skipNotice.segment.category]?.shortLabel || 'Segment'}
              </strong>{' '}
              ({formatDuration(skipNotice.segment.segment[1] - skipNotice.segment.segment[0])})
            </span>
            <button
              type="button"
              onClick={handleUndoSkip}
              className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 font-medium transition-colors"
            >
              Undo
            </button>
          </div>
        )}

        {/* SponsorBlock Manual Skip Prompt */}
        {isWatchView && manualPromptSegment && (
          <div className="absolute bottom-16 right-4 z-20">
            <button
              type="button"
              onClick={handleManualSkip}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-black/90 hover:bg-black text-white text-xs font-semibold border border-white/20 backdrop-blur-md shadow-lg transition-transform active:scale-95"
            >
              <FastForward className="w-4 h-4 text-emerald-400" />
              Skip {SPONSOR_CATEGORY_META[manualPromptSegment.category]?.shortLabel || 'Segment'}
            </button>
          </div>
        )}

        {/* Buffering indicator */}
        {isWatchView && isBuffering && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-10 h-10 rounded-full border-2 border-white/25 border-t-white animate-spin" />
          </div>
        )}

        {/* FULL WATCH VIEW CONTROLS OVERLAY (for direct HTML5 video stream) */}
        {isWatchView && !useEmbedMode && (
          <div
            className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-10 pb-2.5 px-3 sm:px-4 transition-opacity duration-150 ${
              showControls || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {/* Scrubber bar with SponsorBlock segments */}
            <div className="relative w-full h-5 flex items-center group/scrubber mb-1.5">
              <div className="relative w-full h-1.5 group-hover/scrubber:h-2 transition-all rounded-full bg-white/25 overflow-hidden">
                {/* Played progress */}
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${progressPercent}%`,
                    backgroundColor: 'var(--lv-accent)',
                  }}
                />
                {/* SponsorBlock segment markers */}
                {visibleSegments.map((seg) => {
                  const leftPct = Math.max(0, (seg.segment[0] / effectiveDuration) * 100);
                  const widthPct = Math.min(
                    100 - leftPct,
                    ((seg.segment[1] - seg.segment[0]) / effectiveDuration) * 100
                  );
                  if (widthPct <= 0) return null;
                  return (
                    <div
                      key={seg.UUID}
                      title={`${SPONSOR_CATEGORY_META[seg.category]?.label || seg.category}`}
                      className="absolute inset-y-0 opacity-90"
                      style={{
                        left: `${leftPct}%`,
                        width: `${Math.max(widthPct, 0.8)}%`,
                        backgroundColor:
                          SPONSOR_CATEGORY_META[seg.category]?.color || '#22C55E',
                      }}
                    />
                  );
                })}
              </div>

              <input
                type="range"
                aria-label="Seek video timeline"
                min={0}
                max={effectiveDuration}
                step={0.1}
                value={currentTime}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (videoRef.current) videoRef.current.currentTime = val;
                  setCurrentTime(val);
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            {/* Bottom control bar */}
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  aria-label="Rewind 10 seconds"
                  className="hidden sm:flex min-w-[38px] min-h-[38px] items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  aria-label="Forward 10 seconds"
                  className="hidden sm:flex min-w-[38px] min-h-[38px] items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                <div className="hidden md:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setVolume(v);
                      if (videoRef.current) {
                        videoRef.current.volume = v;
                        videoRef.current.muted = v === 0;
                      }
                      setIsMuted(v === 0);
                    }}
                    className="w-16 accent-white cursor-pointer"
                  />
                </div>

                <span className="text-xs font-mono tabular-nums text-white/90 ml-1 whitespace-nowrap">
                  {formatDuration(currentTime)} / {formatDuration(effectiveDuration)}
                </span>
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5">
                {/* Playback speed */}
                <select
                  aria-label="Playback speed"
                  value={playbackRate}
                  onChange={(e) => {
                    const rate = Number(e.target.value);
                    setPlaybackRate(rate);
                    if (videoRef.current) videoRef.current.playbackRate = rate;
                  }}
                  className="bg-white/10 hover:bg-white/20 text-white text-xs font-mono tabular-nums rounded-md px-2 py-1.5 border border-white/10 cursor-pointer focus:outline-none"
                >
                  {SPEED_OPTIONS.map((spd) => (
                    <option key={spd} value={spd} className="bg-zinc-900 text-white">
                      {spd}x
                    </option>
                  ))}
                </select>

                {/* Quality / Audio selector */}
                {!isOfflineSource && allFormats.length > 0 && (
                  <select
                    aria-label="Stream quality"
                    value={activeFormat?.ref || ''}
                    onChange={(e) => {
                      const found = allFormats.find((f) => f.ref === e.target.value);
                      if (found) handleStreamSwitch(found);
                    }}
                    className="hidden sm:block bg-white/10 hover:bg-white/20 text-white text-xs rounded-md px-2 py-1.5 border border-white/10 cursor-pointer max-w-[120px] focus:outline-none"
                  >
                    {allFormats.map((fmt) => (
                      <option key={fmt.ref} value={fmt.ref} className="bg-zinc-900 text-white">
                        {fmt.qualityLabel}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={onToggleAudioOnly}
                  title="Audio-only background mode"
                  aria-label="Toggle audio-only mode"
                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg transition-colors ${
                    isAudioOnly ? 'bg-white text-zinc-950' : 'hover:bg-white/15 text-white'
                  }`}
                >
                  <Headphones className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={togglePictureInPicture}
                  title="Picture-in-Picture"
                  aria-label="Toggle Picture-in-Picture"
                  className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg transition-colors ${
                    isNativePip || isFloatingPip
                      ? 'bg-white text-zinc-950'
                      : 'hover:bg-white/15 text-white'
                  }`}
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="Fullscreen"
                  aria-label="Toggle fullscreen"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-white/15 transition-colors"
                >
                  {isFullscreen ? (
                    <Minimize className="w-4 h-4" />
                  ) : (
                    <Maximize className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DOCKED BACKGROUND MINI-PLAYER CONTROLS (when browsing other views) */}
        {!isWatchView && !isFloatingPip && (
          <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExpandToWatch}
              className="flex-1 min-w-0 text-left py-0.5 focus:outline-none"
            >
              <p className="text-xs font-semibold lv-text truncate">{video.title}</p>
              <p className="text-[11px] lv-muted truncate">
                {video.channelName} · {formatDuration(currentTime)} /{' '}
                {formatDuration(effectiveDuration)}
              </p>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg lv-text hover:bg-white/10"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="Forward 10 seconds"
                className="hidden sm:flex min-w-[36px] min-h-[36px] items-center justify-center rounded-lg lv-text hover:bg-white/10"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={togglePictureInPicture}
                aria-label="Picture in Picture"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg lv-text hover:bg-white/10"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onClosePlayer}
                aria-label="Close mini player"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg lv-muted hover:lv-text hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* FLOATING PIP OVERLAY BAR */}
        {!isWatchView && isFloatingPip && (
          <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/75 rounded-lg p-1 backdrop-blur-sm">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 text-white hover:bg-white/15 rounded"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFloatingPip(false);
                onExpandToWatch();
              }}
              aria-label="Return to watch view"
              className="p-1.5 text-white hover:bg-white/15 rounded"
            >
              <Maximize className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsFloatingPip(false)}
              aria-label="Dock mini player"
              className="p-1.5 text-white hover:bg-white/15 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Slim progress indicator at top/bottom of docked bar */}
      {!isWatchView && !isFloatingPip && (
        <div className="w-full h-0.5 bg-black/20">
          <div
            className="h-full transition-[width] duration-150"
            style={{ width: `${progressPercent}%`, backgroundColor: 'var(--lv-accent)' }}
          />
        </div>
      )}
    </div>
  );
}
