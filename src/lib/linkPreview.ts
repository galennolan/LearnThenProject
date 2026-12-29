import type { OutputPlatform } from '../types';

export interface LinkPreviewMeta {
  imageUrl: string | null;
  metaTitle: string | null;
  publisher: string | null;
}

const CACHE_KEY = 'outputlab_link_previews_v1';
const MAX_CACHE_ENTRIES = 250;

const memoryCache = new Map<string, LinkPreviewMeta>();
const inflightMap = new Map<string, Promise<LinkPreviewMeta>>();
let diskLoaded = false;

function ensureCacheLoaded(): void {
  if (diskLoaded) return;
  diskLoaded = true;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, LinkPreviewMeta>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v === 'object') {
          memoryCache.set(k, v);
        }
      }
    }
  } catch {
    /* ignore storage error */
  }
}

function persistCache(): void {
  try {
    const entries = Array.from(memoryCache.entries()).slice(-MAX_CACHE_ENTRIES);
    const obj: Record<string, LinkPreviewMeta> = {};
    for (const [k, v] of entries) {
      obj[k] = v;
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
  } catch {
    /* ignore storage error */
  }
}

function normalizeUrlKey(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function extractDomainLabel(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

export function getFaviconUrl(rawUrl: string): string {
  const domain = extractDomainLabel(rawUrl);
  if (!domain || domain.includes(' ')) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}

export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id && /^[\w-]{8,15}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[\w-]{8,15}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed') &&
        parts[1] &&
        /^[\w-]{8,15}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    /* invalid URL */
  }
  return null;
}

export function extractInstagramShortcode(rawUrl: string): string | null {
  const m = rawUrl.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : null;
}

const CODE_OR_DOC_HOSTS = [
  'github.com',
  'gist.github.com',
  'gitlab.com',
  'colab.research.google.com',
  'docs.google.com',
  'drive.google.com',
  'sheets.google.com',
];

const NEWS_OR_SOCIAL_PLATFORMS = new Set<string>([
  'news',
  'blog',
  'instagram',
  'youtube',
  'tiktok',
  'linkedin',
]);

/**
 * Menentukan apakah item Hasil termasuk kategori Berita / Artikel / Sosial Media
 * sehingga menampilkan kartu preview gambar + judul.
 */
export function isNewsOrSocialOutput(platform: OutputPlatform | string, rawUrl: string): boolean {
  if (NEWS_OR_SOCIAL_PLATFORMS.has(platform)) return true;
  if (platform === 'github' || platform === 'google_colab' || platform === 'google_docs') {
    return false;
  }
  const host = extractDomainLabel(rawUrl).toLowerCase();
  if (!host) return false;
  return !CODE_OR_DOC_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
}

/**
 * Mengembalikan thumbnail instan (0ms, tanpa fetch) bila tersedia dari pola URL atau cache lokal.
 */
export function getInstantPreviewMeta(rawUrl: string): LinkPreviewMeta | null {
  ensureCacheLoaded();
  const key = normalizeUrlKey(rawUrl);
  const cached = memoryCache.get(key);
  if (cached) return cached;

  const ytId = extractYouTubeId(rawUrl);
  if (ytId) {
    return {
      imageUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      metaTitle: null,
      publisher: 'YouTube',
    };
  }

  const igCode = extractInstagramShortcode(rawUrl);
  if (igCode) {
    return {
      imageUrl: `https://www.instagram.com/p/${encodeURIComponent(igCode)}/media/?size=m`,
      metaTitle: null,
      publisher: 'Instagram',
    };
  }

  return null;
}

/**
 * Mengambil metadata OpenGraph / oEmbed (gambar preview + judul artikel/postingan)
 * secara asinkron dengan cache localStorage agar buka berikutnya instan.
 */
export async function fetchLinkPreviewMeta(rawUrl: string): Promise<LinkPreviewMeta> {
  ensureCacheLoaded();
  const key = normalizeUrlKey(rawUrl);
  if (!key) return { imageUrl: null, metaTitle: null, publisher: null };

  const cached = memoryCache.get(key);
  if (cached) return cached;

  const existingReq = inflightMap.get(key);
  if (existingReq) return existingReq;

  const req = (async (): Promise<LinkPreviewMeta> => {
    const ytId = extractYouTubeId(rawUrl);
    if (ytId) {
      let metaTitle: string | null = null;
      try {
        const res = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`
        );
        if (res.ok) {
          const json = (await res.json()) as { title?: string };
          metaTitle = json.title?.trim() || null;
        }
      } catch {
        /* ignore oembed error */
      }
      const meta: LinkPreviewMeta = {
        imageUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        metaTitle,
        publisher: 'YouTube',
      };
      memoryCache.set(key, meta);
      persistCache();
      return meta;
    }

    const host = extractDomainLabel(rawUrl).toLowerCase();

    // TikTok official CORS oEmbed
    if (host.includes('tiktok.com')) {
      try {
        const res = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(rawUrl)}`
        );
        if (res.ok) {
          const json = (await res.json()) as { thumbnail_url?: string; title?: string };
          if (json.thumbnail_url) {
            const meta: LinkPreviewMeta = {
              imageUrl: json.thumbnail_url,
              metaTitle: json.title?.trim() || null,
              publisher: 'TikTok',
            };
            memoryCache.set(key, meta);
            persistCache();
            return meta;
          }
        }
      } catch {
        /* fallback to microlink */
      }
    }

    const igCode = extractInstagramShortcode(rawUrl);
    const directIgMedia = igCode
      ? `https://www.instagram.com/p/${encodeURIComponent(igCode)}/media/?size=m`
      : null;

    // OpenGraph extraction via Microlink public endpoint (CORS enabled)
    try {
      const res = await fetch(
        `https://api.microlink.io/?url=${encodeURIComponent(rawUrl)}`
      );
      if (res.ok) {
        const json = (await res.json()) as {
          status?: string;
          data?: {
            title?: string;
            publisher?: string;
            image?: { url?: string } | null;
          };
        };
        const img = json.data?.image?.url?.trim() || directIgMedia || null;
        const metaTitle = json.data?.title?.trim() || null;
        const publisher = json.data?.publisher?.trim() || null;
        const meta: LinkPreviewMeta = { imageUrl: img, metaTitle, publisher };
        memoryCache.set(key, meta);
        persistCache();
        return meta;
      }
    } catch {
      /* fallback below */
    }

    const fallback: LinkPreviewMeta = {
      imageUrl: directIgMedia,
      metaTitle: null,
      publisher: null,
    };
    memoryCache.set(key, fallback);
    persistCache();
    return fallback;
  })();

  inflightMap.set(key, req);
  try {
    return await req;
  } finally {
    inflightMap.delete(key);
  }
}
