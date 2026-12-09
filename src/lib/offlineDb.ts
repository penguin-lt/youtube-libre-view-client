import { OfflineDownloadEntry, VideoSummary } from '../types';

const DB_NAME = 'libreview-offline-v1';
const DB_VERSION = 1;
const BLOB_STORE = 'mediaBlobs';
const META_STORE = 'downloadsMeta';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listOfflineDownloads(): Promise<OfflineDownloadEntry[]> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const store = tx.objectStore(META_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as OfflineDownloadEntry[]) || [];
      items.sort((a, b) => b.downloadedAt - a.downloadedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getOfflineMediaBlobUrl(videoId: string): Promise<string | null> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readonly');
    const store = tx.objectStore(BLOB_STORE);
    const req = store.get(videoId);
    req.onsuccess = () => {
      const blob = req.result as Blob | undefined;
      if (!blob) {
        resolve(null);
        return;
      }
      resolve(URL.createObjectURL(blob));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getOfflineMediaBlob(videoId: string): Promise<Blob | null> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BLOB_STORE, 'readonly');
    const store = tx.objectStore(BLOB_STORE);
    const req = store.get(videoId);
    req.onsuccess = () => resolve((req.result as Blob | undefined) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteOfflineDownload(videoId: string): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([BLOB_STORE, META_STORE], 'readwrite');
    tx.objectStore(BLOB_STORE).delete(videoId);
    tx.objectStore(META_STORE).delete(videoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllOfflineDownloads(): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([BLOB_STORE, META_STORE], 'readwrite');
    tx.objectStore(BLOB_STORE).clear();
    tx.objectStore(META_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function downloadStreamToOfflineDb(params: {
  video: VideoSummary;
  streamRef: string;
  qualityLabel: string;
  mimeType: string;
  isAudioOnly: boolean;
  signal?: AbortSignal;
  onProgress?: (receivedBytes: number, totalBytes: number, percent: number) => void;
}): Promise<OfflineDownloadEntry> {
  const response = await fetch(
    `/api/yt/stream?ref=${encodeURIComponent(params.streamRef)}`,
    { signal: params.signal }
  );
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (HTTP ${response.status})`);
  }

  const totalBytes = Number(response.headers.get('content-length') || 0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      receivedBytes += value.byteLength;
      const percent =
        totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 50;
      params.onProgress?.(receivedBytes, totalBytes, percent);
    }
  }

  const blob = new Blob(chunks as BlobPart[], {
    type: params.mimeType || 'video/mp4',
  });

  const entry: OfflineDownloadEntry = {
    id: params.video.id,
    video: params.video,
    qualityLabel: params.qualityLabel,
    mimeType: params.mimeType || 'video/mp4',
    isAudioOnly: params.isAudioOnly,
    sizeBytes: blob.size,
    downloadedAt: Date.now(),
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([BLOB_STORE, META_STORE], 'readwrite');
    tx.objectStore(BLOB_STORE).put(blob, params.video.id);
    tx.objectStore(META_STORE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  params.onProgress?.(blob.size, blob.size, 100);
  return entry;
}

export async function getStorageUsageEstimate(): Promise<{
  usedBytes: number;
  quotaBytes: number;
}> {
  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    return {
      usedBytes: est.usage || 0,
      quotaBytes: est.quota || 0,
    };
  }
  return { usedBytes: 0, quotaBytes: 0 };
}
