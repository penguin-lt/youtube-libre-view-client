export type ThemeId = 'obsidian' | 'paper' | 'slate' | 'moss' | 'amber';

export type SponsorCategory =
  | 'sponsor'
  | 'intro'
  | 'outro'
  | 'selfpromo'
  | 'interaction'
  | 'preview'
  | 'music_offtopic'
  | 'filler';

export type SponsorActionMode = 'auto' | 'manual' | 'show' | 'off';

export interface SponsorSegment {
  UUID: string;
  category: SponsorCategory;
  segment: [number, number];
  actionType: string;
  videoDuration?: number;
}

export interface StreamFormat {
  ref: string;
  qualityLabel: string;
  container: string;
  mimeType: string;
  bitrate?: number;
  hasVideo: boolean;
  hasAudio: boolean;
  isAudioOnly: boolean;
  filesizeBytes?: number;
  width?: number;
  height?: number;
}

export interface VideoChapter {
  title: string;
  startSeconds: number;
}

export interface VideoSummary {
  id: string;
  title: string;
  channelName: string;
  channelId: string;
  channelVerified?: boolean;
  durationSeconds: number;
  viewsCount: number;
  publishedText: string;
  thumbnailUrl: string;
  category: 'tech' | 'science' | 'music' | 'documentary' | 'gaming' | 'all';
  description?: string;
}

export interface VideoDetail extends VideoSummary {
  description: string;
  likeCount?: number;
  subscriberText?: string;
  formats: StreamFormat[];
  audioFormats: StreamFormat[];
  chapters: VideoChapter[];
  relatedVideos: VideoSummary[];
  sourceMode: 'direct-stream' | 'nocookie-embed' | 'offline-vault';
}

export interface ChannelSubscription {
  channelId: string;
  channelName: string;
  subscribedAt: number;
}

export interface WatchHistoryEntry {
  video: VideoSummary;
  watchedAt: number;
  progressSeconds: number;
}

export interface OfflineDownloadEntry {
  id: string;
  video: VideoSummary;
  qualityLabel: string;
  mimeType: string;
  isAudioOnly: boolean;
  sizeBytes: number;
  downloadedAt: number;
}

export interface DownloadProgress {
  videoId: string;
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  status: 'downloading' | 'saving' | 'error';
  error?: string;
}

export interface PrivacySettings {
  stripTrackingParams: boolean;
  pauseWatchHistory: boolean;
  sponsorBlockEnabled: boolean;
  sponsorCategoryModes: Record<SponsorCategory, SponsorActionMode>;
  backgroundAudioPreferred: boolean;
}

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  accentColor: string;
  compactDensity: boolean;
  cornerStyle: 'sharp' | 'balanced' | 'soft';
}

export type AppView = 'home' | 'subscriptions' | 'downloads' | 'watch' | 'settings';
