import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { Innertube, Log } from 'youtubei.js';

Log.setLevel(Log.Level.NONE);

let innertubeInstancePromise: Promise<Innertube> | null = null;
function getInnertube(): Promise<Innertube> {
  if (!innertubeInstancePromise) {
    innertubeInstancePromise = Innertube.create({
      retrieve_player: true,
      generate_session_locally: true,
    }).catch((err) => {
      innertubeInstancePromise = null;
      throw err;
    });
  }
  return innertubeInstancePromise;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const STREAM_SIGNING_KEY = process.env.PROXY_SECRET
  ? crypto.createHash('sha256').update(process.env.PROXY_SECRET).digest()
  : crypto.randomBytes(32);

const CLEAN_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0';

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }

  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
    return true;
  }

  return false;
}

function isAllowedYouTubeMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || isPrivateOrLoopbackHost(parsed.hostname)) return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'googlevideo.com' || host.endsWith('.googlevideo.com')) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function signStreamRef(url: string, mimeType: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: url,
      m: mimeType,
      exp: Date.now() + 5 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', STREAM_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyStreamRef(token: string): { url: string; mimeType: string } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', STREAM_SIGNING_KEY)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u?: string;
      m?: string;
      exp?: number;
    };
    if (!decoded.u || !decoded.exp || decoded.exp < Date.now()) return null;
    const safeUrl = isAllowedYouTubeMediaUrl(decoded.u);
    if (!safeUrl) return null;
    return {
      url: safeUrl.toString(),
      mimeType: decoded.m || 'video/mp4',
    };
  } catch {
    return null;
  }
}

function extractYouTubeId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  try {
    const normalized = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const candidate = url.pathname.slice(1).split('/')[0];
      return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && YOUTUBE_ID_REGEX.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return YOUTUBE_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function extractBalancedJson(source: string, marker: string): unknown | null {
  const idx = source.indexOf(marker);
  if (idx === -1) return null;
  const start = source.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function parseDurationText(text: string | undefined): number {
  if (!text) return 0;
  const clean = text.trim();
  if (!/^\d+(:\d{1,2}){1,2}$/.test(clean)) return 0;
  const parts = clean.split(':').map((n) => Number(n));
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseCountText(text: string | undefined): number {
  if (!text) return 0;
  const compactMatch = /([\d,.]+)\s*([KMB])/i.exec(text);
  if (compactMatch) {
    const base = Number(compactMatch[1].replace(/,/g, ''));
    const unit = compactMatch[2].toUpperCase();
    const mult = unit === 'B' ? 1_000_000_000 : unit === 'M' ? 1_000_000 : 1_000;
    return Math.round(base * mult);
  }
  const digits = text.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

function parseChaptersFromDescription(description: string): Array<{ title: string; startSeconds: number }> {
  if (!description) return [];
  const chapters: Array<{ title: string; startSeconds: number }> = [];
  const lines = description.split(/\r?\n/);
  for (const line of lines) {
    const match = /^\s*(?:[-•]\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s+[-–—|:]?\s*(.+)$/.exec(line);
    if (!match) continue;
    const startSeconds = parseDurationText(match[1]);
    const title = match[2].trim();
    if (title) {
      chapters.push({ title, startSeconds });
    }
  }
  return chapters.slice(0, 30);
}

interface YouTubeSummary {
  id: string;
  title: string;
  channelName: string;
  channelId: string;
  channelVerified: boolean;
  durationSeconds: number;
  viewsCount: number;
  publishedText: string;
  thumbnailUrl: string;
  category: 'tech' | 'science' | 'music' | 'documentary' | 'gaming' | 'all';
  description: string;
}

function collectVideoRenderers(node: unknown, out: YouTubeSummary[], category: YouTubeSummary['category'], seen: Set<string>) {
  if (!node || typeof node !== 'object' || out.length >= 24) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out, category, seen);
      if (out.length >= 24) return;
    }
    return;
  }

  const record = node as Record<string, unknown>;
  const vr = (record.videoRenderer || record.compactVideoRenderer) as
    | {
        videoId?: string;
        title?: { runs?: Array<{ text?: string }>; simpleText?: string };
        ownerText?: {
          runs?: Array<{
            text?: string;
            navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
          }>;
        };
        longBylineText?: {
          runs?: Array<{
            text?: string;
            navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
          }>;
        };
        shortBylineText?: {
          runs?: Array<{
            text?: string;
            navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
          }>;
        };
        ownerBadges?: Array<{ metadataBadgeRenderer?: { style?: string } }>;
        lengthText?: { simpleText?: string };
        viewCountText?: { simpleText?: string; runs?: Array<{ text?: string }> };
        shortViewCountText?: { simpleText?: string };
        publishedTimeText?: { simpleText?: string };
      }
    | undefined;

  if (vr?.videoId && YOUTUBE_ID_REGEX.test(vr.videoId) && !seen.has(vr.videoId)) {
    seen.add(vr.videoId);
    const title =
      vr.title?.simpleText || vr.title?.runs?.map((r) => r.text || '').join('') || 'YouTube Video';
    const byline = vr.ownerText?.runs?.[0] || vr.longBylineText?.runs?.[0] || vr.shortBylineText?.runs?.[0];
    const channelName = byline?.text || 'YouTube Creator';
    const channelId = byline?.navigationEndpoint?.browseEndpoint?.browseId || `ch-${vr.videoId}`;
    const viewStr =
      vr.viewCountText?.simpleText ||
      vr.viewCountText?.runs?.map((r) => r.text || '').join('') ||
      vr.shortViewCountText?.simpleText;

    out.push({
      id: vr.videoId,
      title,
      channelName,
      channelId,
      channelVerified: Boolean(vr.ownerBadges?.length),
      durationSeconds: parseDurationText(vr.lengthText?.simpleText),
      viewsCount: parseCountText(viewStr),
      publishedText: vr.publishedTimeText?.simpleText || 'YouTube',
      thumbnailUrl: `/api/yt/thumb?id=${encodeURIComponent(vr.videoId)}`,
      category,
      description: '',
    });
  }

  for (const val of Object.values(record)) {
    if (val && typeof val === 'object') {
      collectVideoRenderers(val, out, category, seen);
      if (out.length >= 24) return;
    }
  }
}

async function searchYouTubeDirect(
  query: string,
  category: YouTubeSummary['category'] = 'tech'
): Promise<YouTubeSummary[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': CLEAN_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const initialData = extractBalancedJson(html, 'var ytInitialData = ');
    if (!initialData) return [];

    const results: YouTubeSummary[] = [];
    collectVideoRenderers(initialData, results, category, new Set());
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTubeVideoDirect(videoId: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  let html = '';
  try {
    const resp = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`, {
      signal: controller.signal,
      headers: {
        'User-Agent': CLEAN_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (resp.ok) {
      html = await resp.text();
    }
  } catch {
    // fallback below
  } finally {
    clearTimeout(timer);
  }

  const initialData = html ? (extractBalancedJson(html, 'var ytInitialData = ') as Record<string, unknown> | null) : null;
  let playerResp = html
    ? (extractBalancedJson(html, 'var ytInitialPlayerResponse = ') as Record<string, unknown> | null)
    : null;

  // Attempt direct YouTube InnerTube player if watch HTML lacks streamingData
  const hasWatchStreams = Boolean(
    (playerResp?.streamingData as { formats?: unknown[] } | undefined)?.formats?.length
  );
  if (!hasWatchStreams) {
    const clients = [
      {
        clientName: 'ANDROID_VR',
        clientVersion: '1.60.19',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        osName: 'Android',
        osVersion: '12L',
        hl: 'en',
        gl: 'US',
        ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      },
      {
        clientName: 'IOS',
        clientVersion: '20.10.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        hl: 'en',
        gl: 'US',
        ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
      },
    ];

    for (const c of clients) {
      try {
        const innerCtrl = new AbortController();
        const innerTimer = setTimeout(() => innerCtrl.abort(), 3500);
        const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          signal: innerCtrl.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': c.ua,
          },
          body: JSON.stringify({
            videoId,
            context: { client: c },
            contentCheckOk: true,
            racyCheckOk: true,
          }),
        });
        clearTimeout(innerTimer);
        if (r.ok) {
          const j = (await r.json()) as Record<string, unknown>;
          const sd = j?.streamingData as { formats?: unknown[] } | undefined;
          if (sd?.formats?.length) {
            playerResp = j;
            break;
          }
        }
      } catch {
        // continue
      }
    }
  }

  // Extract metadata from ytInitialData primary/secondary contents
  const primaryContents =
    (
      initialData?.contents as {
        twoColumnWatchNextResults?: {
          results?: { results?: { contents?: Array<Record<string, unknown>> } };
          secondaryResults?: { secondaryResults?: { results?: unknown[] } };
        };
      }
    )?.twoColumnWatchNextResults?.results?.results?.contents || [];

  const primaryInfo = primaryContents.find((c) => c.videoPrimaryInfoRenderer)
    ?.videoPrimaryInfoRenderer as
    | {
        title?: { runs?: Array<{ text?: string }> };
        viewCount?: { videoViewCountRenderer?: { viewCount?: { simpleText?: string } } };
        dateText?: { simpleText?: string };
      }
    | undefined;

  const secondaryInfo = primaryContents.find((c) => c.videoSecondaryInfoRenderer)
    ?.videoSecondaryInfoRenderer as
    | {
        owner?: {
          videoOwnerRenderer?: {
            title?: {
              runs?: Array<{
                text?: string;
                navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
              }>;
            };
            subscriberCountText?: { simpleText?: string };
            badges?: Array<unknown>;
          };
        };
        attributedDescription?: { content?: string };
        description?: { runs?: Array<{ text?: string }> };
      }
    | undefined;

  const videoDetails = playerResp?.videoDetails as
    | {
        title?: string;
        author?: string;
        channelId?: string;
        lengthSeconds?: string;
        viewCount?: string;
        shortDescription?: string;
      }
    | undefined;

  let title =
    primaryInfo?.title?.runs?.map((r) => r.text || '').join('') ||
    videoDetails?.title ||
    '';

  let channelName =
    secondaryInfo?.owner?.videoOwnerRenderer?.title?.runs?.[0]?.text ||
    videoDetails?.author ||
    '';

  let channelId =
    secondaryInfo?.owner?.videoOwnerRenderer?.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint
      ?.browseId ||
    videoDetails?.channelId ||
    `ch-${videoId}`;

  // Fallback to YouTube oEmbed if watch HTML was throttled
  if (!title) {
    try {
      const oembedResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}&format=json`,
        { headers: { 'User-Agent': CLEAN_USER_AGENT } }
      );
      if (oembedResp.ok) {
        const oe = (await oembedResp.json()) as {
          title?: string;
          author_name?: string;
          author_url?: string;
        };
        title = oe.title || `YouTube Video (${videoId})`;
        channelName = oe.author_name || 'YouTube Creator';
        if (oe.author_url) {
          channelId = oe.author_url.split('/').pop() || channelId;
        }
      }
    } catch {
      // ignore
    }
  }

  if (!title) return null;

  const description =
    secondaryInfo?.attributedDescription?.content ||
    secondaryInfo?.description?.runs?.map((r) => r.text || '').join('') ||
    videoDetails?.shortDescription ||
    '';

  const streamingData = playerResp?.streamingData as
    | {
        formats?: Array<{
          url?: string;
          mimeType?: string;
          qualityLabel?: string;
          bitrate?: number;
          contentLength?: string;
          width?: number;
          height?: number;
        }>;
        adaptiveFormats?: Array<{
          url?: string;
          mimeType?: string;
          bitrate?: number;
          contentLength?: string;
          audioQuality?: string;
        }>;
      }
    | undefined;

  let formats: Array<{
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
  }> = [];

  let audioFormats: Array<{
    ref: string;
    qualityLabel: string;
    container: string;
    mimeType: string;
    bitrate?: number;
    hasVideo: boolean;
    hasAudio: boolean;
    isAudioOnly: boolean;
    filesizeBytes?: number;
  }> = [];

  // Try NewPipe-style youtubei.js extraction + signature/n-parameter deciphering first
  try {
    const yt = await getInnertube();
    for (const client of ['TV', 'ANDROID_VR', 'WEB'] as const) {
      try {
        const info = await yt.getBasicInfo(videoId, { client });
        const rawFormats = info.streaming_data?.formats || [];
        const rawAdaptive = info.streaming_data?.adaptive_formats || [];
        if (rawFormats.length > 0 || rawAdaptive.length > 0) {
          for (const f of rawFormats) {
            try {
              const url = await f.decipher(yt.session.player);
              if (!url || !isAllowedYouTubeMediaUrl(url)) continue;
              const mime = (f.mime_type || 'video/mp4').split(';')[0];
              formats.push({
                ref: signStreamRef(url, mime),
                qualityLabel: f.quality_label || 'Auto',
                container: mime.includes('webm') ? 'webm' : 'mp4',
                mimeType: mime,
                bitrate: f.bitrate,
                hasVideo: true,
                hasAudio: true,
                isAudioOnly: false,
                filesizeBytes: f.content_length,
                width: f.width,
                height: f.height,
              });
            } catch {
              // skip undecipherable format
            }
          }
          for (const f of rawAdaptive) {
            if (!f.mime_type?.startsWith('audio/')) continue;
            try {
              const url = await f.decipher(yt.session.player);
              if (!url || !isAllowedYouTubeMediaUrl(url)) continue;
              const mime = f.mime_type.split(';')[0];
              audioFormats.push({
                ref: signStreamRef(url, mime),
                qualityLabel: f.audio_quality
                  ? `Audio (${f.audio_quality.replace('AUDIO_QUALITY_', '')})`
                  : 'Audio Stream',
                container: mime.includes('webm') ? 'webm' : 'm4a',
                mimeType: mime,
                bitrate: f.bitrate,
                hasVideo: false,
                hasAudio: true,
                isAudioOnly: true,
                filesizeBytes: f.content_length,
              });
              if (audioFormats.length >= 3) break;
            } catch {
              // skip
            }
          }
          if (formats.length > 0 || audioFormats.length > 0) break;
        }
      } catch {
        // try next InnerTube client
      }
    }
  } catch {
    // fallback to raw streamingData parsing below
  }

  if (formats.length === 0 && audioFormats.length === 0) {
    formats = (streamingData?.formats || [])
      .filter((f) => f.url && isAllowedYouTubeMediaUrl(f.url))
      .map((f) => {
        const mime = (f.mimeType || 'video/mp4').split(';')[0];
        return {
          ref: signStreamRef(f.url!, mime),
          qualityLabel: f.qualityLabel || 'Auto',
          container: mime.includes('webm') ? 'webm' : 'mp4',
          mimeType: mime,
          bitrate: f.bitrate,
          hasVideo: true,
          hasAudio: true,
          isAudioOnly: false,
          filesizeBytes: f.contentLength ? Number(f.contentLength) : undefined,
          width: f.width,
          height: f.height,
        };
      });

    audioFormats = (streamingData?.adaptiveFormats || [])
      .filter((f) => f.url && f.mimeType?.startsWith('audio/') && isAllowedYouTubeMediaUrl(f.url))
      .slice(0, 3)
      .map((f) => {
        const mime = (f.mimeType || 'audio/mp4').split(';')[0];
        return {
          ref: signStreamRef(f.url!, mime),
          qualityLabel: f.audioQuality
            ? `Audio (${f.audioQuality.replace('AUDIO_QUALITY_', '')})`
            : 'Audio Stream',
          container: mime.includes('webm') ? 'webm' : 'm4a',
          mimeType: mime,
          bitrate: f.bitrate,
          hasVideo: false,
          hasAudio: true,
          isAudioOnly: true,
          filesizeBytes: f.contentLength ? Number(f.contentLength) : undefined,
        };
      });
  }

  const relatedVideos: YouTubeSummary[] = [];
  const secondaryNode = (
    initialData?.contents as {
      twoColumnWatchNextResults?: { secondaryResults?: unknown };
    }
  )?.twoColumnWatchNextResults?.secondaryResults;

  if (secondaryNode) {
    collectVideoRenderers(secondaryNode, relatedVideos, 'tech', new Set([videoId]));
  }

  // If watch HTML had minimal related items, populate related from YouTube search using video title
  if (relatedVideos.length === 0) {
    const querySeed = title.split(/\s+/).slice(0, 4).join(' ');
    const searchRel = await searchYouTubeDirect(querySeed, 'tech');
    for (const item of searchRel) {
      if (item.id !== videoId) relatedVideos.push(item);
      if (relatedVideos.length >= 10) break;
    }
  }

  const viewsText = primaryInfo?.viewCount?.videoViewCountRenderer?.viewCount?.simpleText;
  const viewsCount =
    parseCountText(viewsText) || (videoDetails?.viewCount ? Number(videoDetails.viewCount) : 0);

  return {
    id: videoId,
    title,
    channelName: channelName || 'YouTube Creator',
    channelId,
    channelVerified: Boolean(secondaryInfo?.owner?.videoOwnerRenderer?.badges?.length),
    durationSeconds: videoDetails?.lengthSeconds ? Number(videoDetails.lengthSeconds) : 0,
    viewsCount,
    publishedText: primaryInfo?.dateText?.simpleText || 'YouTube',
    thumbnailUrl: `/api/yt/thumb?id=${encodeURIComponent(videoId)}`,
    category: 'tech' as const,
    description,
    subscriberText: secondaryInfo?.owner?.videoOwnerRenderer?.subscriberCountText?.simpleText,
    formats,
    audioFormats,
    chapters: parseChaptersFromDescription(description),
    relatedVideos: relatedVideos.slice(0, 12),
    sourceMode: formats.length > 0 || audioFormats.length > 0 ? 'direct-stream' : 'nocookie-embed',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.use((_req, res, next) => {
    // YouTube embed player throws Error 153 when Referrer-Policy is no-referrer
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // YouTube-only category discovery feed
  app.get('/api/yt/feed', async (req, res) => {
    const category = String(req.query.category || 'all').toLowerCase() as YouTubeSummary['category'];
    const queryMap: Record<string, string> = {
      all: 'technology science documentary studio session 4k',
      tech: 'systems programming software engineering talk',
      science: 'astrophysics quantum biology documentary 4k',
      music: 'modular synthesizer ambient live session',
      documentary: 'space exploration engineering documentary',
      gaming: 'indie game design architecture breakdown',
    };
    const q = queryMap[category] || queryMap.all;
    const videos = await searchYouTubeDirect(q, category === 'all' ? 'tech' : category);
    res.json({ videos });
  });

  // YouTube-only search & URL resolver
  app.get('/api/yt/search', async (req, res) => {
    const rawQuery = String(req.query.q || '').trim().slice(0, 160);
    if (!rawQuery) {
      res.status(400).json({ error: 'Search query is required' });
      return;
    }

    const directId = extractYouTubeId(rawQuery);
    if (directId) {
      const detail = await fetchYouTubeVideoDirect(directId);
      if (detail) {
        res.json({
          videos: [
            {
              id: detail.id,
              title: detail.title,
              channelName: detail.channelName,
              channelId: detail.channelId,
              channelVerified: detail.channelVerified,
              durationSeconds: detail.durationSeconds,
              viewsCount: detail.viewsCount,
              publishedText: detail.publishedText,
              thumbnailUrl: detail.thumbnailUrl,
              category: detail.category,
              description: detail.description,
            },
          ],
          directMatchId: directId,
        });
        return;
      }
    }

    const videos = await searchYouTubeDirect(rawQuery, 'tech');
    res.json({ videos });
  });

  // YouTube video details + signed googlevideo.com stream formats
  app.get('/api/yt/video/:id', async (req, res) => {
    const id = req.params.id;
    if (!YOUTUBE_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid YouTube video ID' });
      return;
    }

    const detail = await fetchYouTubeVideoDirect(id);
    if (!detail) {
      res.status(404).json({ error: 'YouTube video could not be loaded' });
      return;
    }
    res.json(detail);
  });

  // Privacy-preserving SponsorBlock SHA-256 4-char hash prefix lookup
  app.get('/api/sponsorblock/:videoId', async (req, res) => {
    const videoId = req.params.videoId;
    if (!YOUTUBE_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID' });
      return;
    }

    const sha256Prefix = crypto
      .createHash('sha256')
      .update(videoId)
      .digest('hex')
      .slice(0, 4);

    const categories = JSON.stringify([
      'sponsor',
      'selfpromo',
      'interaction',
      'intro',
      'outro',
      'preview',
      'music_offtopic',
      'filler',
    ]);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch(
        `https://sponsor.ajay.app/api/skipSegments/${sha256Prefix}?categories=${encodeURIComponent(
          categories
        )}`,
        {
          signal: controller.signal,
          headers: { 'User-Agent': CLEAN_USER_AGENT, Accept: 'application/json' },
        }
      );
      if (!resp.ok) {
        res.json({ segments: [] });
        return;
      }
      const data = (await resp.json()) as Array<{
        videoID?: string;
        segments?: Array<{
          UUID: string;
          category: string;
          segment: [number, number];
          actionType: string;
          videoDuration?: number;
        }>;
      }>;
      const match = Array.isArray(data)
        ? data.find((entry) => entry.videoID === videoId)
        : undefined;
      res.json({ segments: match?.segments || [] });
    } catch {
      res.json({ segments: [] });
    } finally {
      clearTimeout(timer);
    }
  });

  // Direct YouTube thumbnail fetch (no cookies/referrers)
  app.get('/api/yt/thumb', async (req, res) => {
    const id = String(req.query.id || '');
    if (!YOUTUBE_ID_REGEX.test(id)) {
      res.status(400).end();
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const upstream = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, {
        signal: controller.signal,
        headers: { 'User-Agent': CLEAN_USER_AGENT },
      });
      if (!upstream.ok || !upstream.body) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      await pipeline(Readable.fromWeb(upstream.body as never), res);
    } catch {
      if (!res.headersSent) res.status(502).end();
    } finally {
      clearTimeout(timer);
    }
  });

  // Direct YouTube googlevideo.com stream transport (HTTP Range + offline download support)
  app.get('/api/yt/stream', async (req, res) => {
    const ref = String(req.query.ref || '');
    const verified = verifyStreamRef(ref);
    if (!verified) {
      res.status(403).json({ error: 'Invalid or expired stream token' });
      return;
    }

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    try {
      const upstreamHeaders: Record<string, string> = {
        'User-Agent': CLEAN_USER_AGENT,
      };
      if (typeof req.headers.range === 'string') {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(verified.url, {
        headers: upstreamHeaders,
        signal: controller.signal,
        redirect: 'follow',
      });

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'YouTube stream unavailable' });
        return;
      }

      res.status(upstream.status);
      res.setHeader(
        'Content-Type',
        upstream.headers.get('content-type') || verified.mimeType || 'video/mp4'
      );
      res.setHeader('Accept-Ranges', 'bytes');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstream.body) {
        res.end();
        return;
      }

      await pipeline(Readable.fromWeb(upstream.body as never), res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Stream interrupted' });
      }
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LibreView YouTube server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
