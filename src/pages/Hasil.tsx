import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { listAllContent, type ContentWithSource } from '../services/learning';
import { deleteOutput, updateOutput } from '../services/projects';
import type { Output, OutputPlatform } from '../types';
import { PLATFORM_LABELS } from '../types';
import {
  extractDomainLabel,
  extractInstagramShortcode,
  fetchLinkPreviewMeta,
  getFaviconUrl,
  getInstantPreviewMeta,
  isNewsOrSocialOutput,
  type LinkPreviewMeta,
} from '../lib/linkPreview';
import { isValidUrl } from '../lib/time';
import { useToast } from '../hooks/useToast';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  SecondaryButton,
  SelectInput,
  TextInput,
} from '../components/ui';

const PLATFORM_PILL_CLS: Record<string, string> = {
  news: 'bg-sky-50 text-sky-800 border-sky-200',
  blog: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  instagram: 'bg-pink-50 text-pink-700 border-pink-200',
  youtube: 'bg-rose-50 text-rose-700 border-rose-200',
  tiktok: 'bg-slate-900 text-white border-slate-900',
  linkedin: 'bg-blue-50 text-blue-700 border-blue-200',
  github: 'bg-slate-100 text-slate-800 border-slate-200',
  google_colab: 'bg-amber-50 text-amber-800 border-amber-200',
  google_docs: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  other: 'bg-slate-100 text-slate-700 border-slate-200',
};

const TECH_SHORT_CODE: Record<string, string> = {
  github: 'GH',
  google_colab: 'CLB',
  google_docs: 'DOC',
  other: 'LINK',
};

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function MediaThumbnail({
  url,
  platform,
  title,
  preview,
  loadingPreview,
}: {
  url: string;
  platform: Output['platform'];
  title: string;
  preview: LinkPreviewMeta | null;
  loadingPreview: boolean;
}) {
  const igCode = extractInstagramShortcode(url);
  const directIgSrc = igCode
    ? `https://www.instagram.com/p/${encodeURIComponent(igCode)}/media/?size=m`
    : '';

  const primarySrc = preview?.imageUrl || directIgSrc || '';
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [faviconFailed, setFaviconFailed] = useState(false);

  useEffect(() => {
    setFailedSrc(null);
    setFaviconFailed(false);
  }, [url, primarySrc]);

  const activeSrc =
    primarySrc && primarySrc !== failedSrc
      ? primarySrc
      : directIgSrc && directIgSrc !== failedSrc
        ? directIgSrc
        : '';

  const domain = extractDomainLabel(url);
  const favicon = getFaviconUrl(url);
  const label = PLATFORM_LABELS[platform] ?? platform;

  if (loadingPreview && !activeSrc) {
    return (
      <div className="h-20 w-24 sm:h-24 sm:w-32 shrink-0 rounded-xl border border-slate-200 bg-slate-100 animate-pulse" />
    );
  }

  if (activeSrc) {
    return (
      <div className="relative h-20 w-24 sm:h-24 sm:w-32 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        <img
          src={activeSrc}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(activeSrc)}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div className="h-20 w-24 sm:h-24 sm:w-32 shrink-0 rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-slate-100 p-2 flex flex-col items-center justify-center text-center gap-1 select-none">
      {favicon && !faviconFailed ? (
        <img
          src={favicon}
          alt={domain}
          loading="lazy"
          onError={() => setFaviconFailed(true)}
          className="h-6 w-6 rounded-md object-contain"
        />
      ) : (
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </span>
      )}
      <span className="max-w-full truncate text-[10px] font-semibold text-slate-500">
        {domain}
      </span>
    </div>
  );
}

function HasilCard({
  c,
  onChanged,
  onDeleted,
}: {
  c: ContentWithSource;
  onChanged: (o: Output) => void;
  onDeleted: (id: string) => void;
}) {
  const { push } = useToast();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(c.title);
  const [platform, setPlatform] = useState<Output['platform']>(c.platform);
  const [url, setUrl] = useState(c.url);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isVisualCard = isNewsOrSocialOutput(c.platform, c.url);
  const [preview, setPreview] = useState<LinkPreviewMeta | null>(() =>
    isVisualCard ? getInstantPreviewMeta(c.url) : null
  );
  const [loadingPreview, setLoadingPreview] = useState<boolean>(
    () => isVisualCard && !getInstantPreviewMeta(c.url)?.imageUrl
  );

  useEffect(() => {
    let active = true;
    if (!isVisualCard || !isValidUrl(c.url)) {
      setPreview(null);
      setLoadingPreview(false);
      return;
    }

    const instant = getInstantPreviewMeta(c.url);
    if (instant) {
      setPreview(instant);
    }
    setLoadingPreview(!instant?.imageUrl);

    fetchLinkPreviewMeta(c.url)
      .then((meta) => {
        if (!active) return;
        setPreview(meta);
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });

    return () => {
      active = false;
    };
  }, [c.url, isVisualCard]);

  const save = async () => {
    setErr('');
    if (!title.trim()) {
      setErr('Judul wajib diisi.');
      return;
    }
    if (!isValidUrl(url.trim())) {
      setErr('URL tidak valid. Gunakan http(s)://...');
      return;
    }
    setBusy(true);
    try {
      const updated = await updateOutput(c.id, c.project_id, {
        title: title.trim(),
        platform,
        url: url.trim(),
      });
      onChanged(updated);
      setEditing(false);
      push('Hasil diperbarui.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteOutput(c.id);
      onDeleted(c.id);
      push('Hasil dihapus.');
    } catch (e) {
      push(e instanceof Error ? e.message : 'Gagal menghapus.', 'error');
      setDeleting(false);
      setConfirming(false);
    }
  };

  const domain = extractDomainLabel(c.url);
  const dateLabel = formatShortDate(c.published_at ?? c.created_at);
  const platformLabel = PLATFORM_LABELS[c.platform] ?? c.platform;
  const pillCls = PLATFORM_PILL_CLS[c.platform] ?? PLATFORM_PILL_CLS.other;

  const displayTitle = c.title.trim() || preview?.metaTitle || domain;
  const showFetchedSubtitle =
    isVisualCard &&
    Boolean(preview?.metaTitle) &&
    preview!.metaTitle!.toLowerCase() !== displayTitle.toLowerCase() &&
    displayTitle.length < 28;

  return (
    <Card className="p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 hover:border-slate-300 transition">
      <div className="space-y-2.5">
        <div className="group flex items-start gap-3">
          {isVisualCard ? (
            <a
              href={c.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Buka ${displayTitle}`}
              className="shrink-0"
            >
              <MediaThumbnail
                url={c.url}
                platform={c.platform}
                title={displayTitle}
                preview={preview}
                loadingPreview={loadingPreview}
              />
            </a>
          ) : (
            <a
              href={c.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Buka ${displayTitle}`}
              className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-[11px] font-bold tracking-wider text-slate-600 hover:border-slate-300 hover:bg-slate-100 transition"
            >
              {TECH_SHORT_CODE[c.platform] ?? 'LINK'}
            </a>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            {/* Meta Row: Platform + Domain + Tanggal */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${pillCls}`}>
                {platformLabel}
              </span>
              {c.is_primary && <Badge>Utama</Badge>}
              <span className="truncate max-w-[140px] sm:max-w-[180px] font-medium text-slate-500">
                {preview?.publisher || domain}
              </span>
              {dateLabel && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="whitespace-nowrap">{dateLabel}</span>
                </>
              )}
            </div>

            {/* Judul Utama (Klik langsung buka link) */}
            <a
              href={c.url}
              target="_blank"
              rel="noreferrer"
              className="block text-sm font-bold leading-snug text-slate-900 line-clamp-2 group-hover:text-indigo-600 hover:underline"
              title={displayTitle}
            >
              {displayTitle}
            </a>

            {showFetchedSubtitle && (
              <p className="text-xs text-slate-500 line-clamp-1" title={preview?.metaTitle ?? ''}>
                {preview?.metaTitle}
              </p>
            )}

            {c.learning_title && (
              <p className="text-[11px] text-slate-500 truncate">
                Dari materi:{' '}
                {c.learning_item_id ? (
                  <Link
                    to={`/materi/${c.learning_item_id}`}
                    className="font-medium text-slate-700 underline hover:text-indigo-600"
                  >
                    {c.learning_title}
                  </Link>
                ) : (
                  <span className="font-medium text-slate-700">{c.learning_title}</span>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Insight Belajar Ringkas */}
        {c.key_insight && (
          <div className="rounded-lg border-l-2 border-indigo-500 bg-indigo-50/50 px-2.5 py-1.5 text-[11px] text-indigo-900 line-clamp-2">
            <span className="font-semibold">Insight: </span>
            <span className="text-indigo-800">{c.key_insight}</span>
          </div>
        )}
      </div>

      {/* Mode Edit atau Baris Aksi Ringkas */}
      {editing ? (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <Field label="Judul *">
            <TextInput value={title} onChange={(e) => setTitle(e.target.value)} className="py-1.5 text-xs" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Field label="Platform">
              <SelectInput
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Output['platform'])}
                className="py-1.5 text-xs"
              >
                {(Object.keys(PLATFORM_LABELS) as OutputPlatform[]).map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_LABELS[p]}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="URL *">
              <TextInput
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                inputMode="url"
                className="py-1.5 text-xs"
              />
            </Field>
          </div>
          {err && <p className="text-xs font-medium text-rose-600">{err}</p>}
          <div className="flex gap-2">
            <SecondaryButton
              type="button"
              onClick={() => {
                setEditing(false);
                setTitle(c.title);
                setPlatform(c.platform);
                setUrl(c.url);
                setErr('');
              }}
              className="flex-1 py-1.5 text-xs"
            >
              Batal
            </SecondaryButton>
            <Button type="button" onClick={save} disabled={busy} className="flex-1 py-1.5 text-xs">
              {busy ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
          <a
            href={c.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700 hover:underline truncate"
          >
            <span>Buka {isVisualCard ? platformLabel : domain}</span>
            <span aria-hidden="true">↗</span>
          </a>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
            >
              Ubah
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="text-[11px] font-medium text-rose-600 hover:text-rose-700 hover:underline"
            >
              Hapus
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title="Hapus hasil ini?"
          message={`"${c.title}" akan dihapus permanen. Lanjutkan?`}
          onCancel={() => setConfirming(false)}
          onConfirm={remove}
          busy={deleting}
        />
      )}
    </Card>
  );
}

/** Hasil: semua karya, berita, & konten sosmed yang pernah diproduksi. */
export default function HasilPage() {
  const [items, setItems] = useState<ContentWithSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await listAllContent());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat hasil.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const platformsInUse = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.platform, (counts.get(item.platform) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((c) => {
      const matchSearch =
        q === '' ||
        c.title.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q) ||
        Boolean(c.learning_title && c.learning_title.toLowerCase().includes(q)) ||
        Boolean(c.key_insight && c.key_insight.toLowerCase().includes(q));

      const matchPlatform = selectedPlatform === 'all' || c.platform === selectedPlatform;
      return matchSearch && matchPlatform;
    });
  }, [items, search, selectedPlatform]);

  if (loading) return <Loading text="Memuat hasil karya..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Hasil Karya &amp; Publikasi
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {items.length} karya nyata terpublikasi (berita, artikel, sosmed, &amp; repositori).
          </p>
        </div>
      </div>

      {items.length > 0 && (
        <Card className="p-3 space-y-2.5">
          <TextInput
            placeholder="Cari judul berita/konten, domain, materi, atau insight..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="py-2 text-xs"
          />

          {platformsInUse.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedPlatform('all')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  selectedPlatform === 'all'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                }`}
              >
                <span>Semua</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    selectedPlatform === 'all' ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {items.length}
                </span>
              </button>
              {platformsInUse.map(([p, count]) => {
                const active = selectedPlatform === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setSelectedPlatform(p)}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                    }`}
                  >
                    <span>{PLATFORM_LABELS[p as OutputPlatform] ?? p}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="Belum ada hasil karya"
          desc="Buka salah satu materi belajarmu, tandai selesai, lalu simpan link berita, sosmed, atau karya pertamamu di sana."
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title="Tidak ada hasil yang sesuai"
          desc="Coba ubah kata kunci atau pilih filter platform lain di atas."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredItems.map((c) => (
            <HasilCard
              key={c.id}
              c={c}
              onChanged={(o) =>
                setItems((list) => list.map((x) => (x.id === o.id ? { ...x, ...o } : x)))
              }
              onDeleted={(id) => setItems((list) => list.filter((x) => x.id !== id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
