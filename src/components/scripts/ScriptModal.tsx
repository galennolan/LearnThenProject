import { useEffect, useMemo, useState } from 'react';
import { formatDotNumber } from '../../lib/igCsvParser';
import { findMatchingIgPost } from '../../services/scripts';
import { isValidUrl, todayJakartaISO } from '../../lib/time';
import type { IgPostItem } from '../../types/lapIg';
import type { ContentScript, ContentScriptInput, ScriptStatus } from '../../types/scripts';
import { SCRIPT_STATUS_LABELS } from '../../types/scripts';
import { Button, Field, SecondaryButton, SelectInput, TextArea, TextInput } from '../ui';

interface ScriptModalProps {
  isOpen: boolean;
  editingScript: ContentScript | null;
  igPosts: IgPostItem[];
  onClose: () => void;
  onSave: (input: ContentScriptInput, editingId?: string) => Promise<void>;
}

export function ScriptModal({
  isOpen,
  editingScript,
  igPosts,
  onClose,
  onSave,
}: ScriptModalProps) {
  const [title, setTitle] = useState('');
  const [targetAccount, setTargetAccount] = useState('');
  const [shootDate, setShootDate] = useState(todayJakartaISO());
  const [status, setStatus] = useState<ScriptStatus>('draft');
  const [hook, setHook] = useState('');
  const [scriptBody, setScriptBody] = useState('');
  const [cta, setCta] = useState('');
  const [tiktokUrl, setTiktokUrl] = useState('');
  const [tiktokViews, setTiktokViews] = useState('0');
  const [igPermalink, setIgPermalink] = useState('');
  const [igPostId, setIgPostId] = useState('');
  const [igSearch, setIgSearch] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErr('');
    if (editingScript) {
      setTitle(editingScript.title);
      setTargetAccount(editingScript.target_account || '');
      setShootDate(editingScript.shoot_date || '');
      setStatus(editingScript.status);
      setHook(editingScript.hook || '');
      setScriptBody(editingScript.script_body || '');
      setCta(editingScript.cta || '');
      setTiktokUrl(editingScript.tiktok_url || '');
      setTiktokViews(String(editingScript.tiktok_views || 0));
      setIgPermalink(editingScript.ig_permalink || '');
      setIgPostId(editingScript.ig_post_id || '');
      setIgSearch('');
      setNotes(editingScript.notes || '');
    } else {
      setTitle('');
      setTargetAccount('');
      setShootDate(todayJakartaISO());
      setStatus('draft');
      setHook('');
      setScriptBody('');
      setCta('');
      setTiktokUrl('');
      setTiktokViews('0');
      setIgPermalink('');
      setIgPostId('');
      setIgSearch('');
      setNotes('');
    }
  }, [isOpen, editingScript]);

  const matchedIgPost = useMemo(
    () =>
      findMatchingIgPost(
        { ig_post_id: igPostId || null, ig_permalink: igPermalink || null },
        igPosts
      ),
    [igPostId, igPermalink, igPosts]
  );

  const filteredIgPosts = useMemo(() => {
    const q = igSearch.trim().toLowerCase();
    if (!q) return igPosts;
    return igPosts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        p.permalink.toLowerCase().includes(q)
    );
  }, [igPosts, igSearch]);

  if (!isOpen) return null;

  const handleSelectIgPost = (selectedPostId: string) => {
    if (!selectedPostId) {
      setIgPostId('');
      return;
    }
    const found = igPosts.find((p) => p.post_id === selectedPostId);
    if (found) {
      setIgPostId(found.post_id);
      setIgPermalink(found.permalink);
      if (!targetAccount.trim() && found.username) {
        setTargetAccount(`@${found.username}`);
      }
      if (status !== 'published') {
        setStatus('published');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!title.trim()) {
      setErr('Judul naskah wajib diisi.');
      return;
    }
    if (tiktokUrl.trim() && !isValidUrl(tiktokUrl.trim())) {
      setErr('Link TikTok tidak valid. Gunakan awalan http:// atau https://');
      return;
    }
    if (igPermalink.trim() && !isValidUrl(igPermalink.trim())) {
      setErr('Link Instagram tidak valid. Gunakan awalan http:// atau https://');
      return;
    }

    setBusy(true);
    try {
      await onSave(
        {
          title: title.trim(),
          target_account: targetAccount.trim() || null,
          hook: hook.trim() || null,
          script_body: scriptBody.trim(),
          cta: cta.trim() || null,
          shoot_date: shootDate || null,
          status,
          tiktok_url: tiktokUrl.trim() || null,
          tiktok_views: Number(tiktokViews) || 0,
          ig_permalink: igPermalink.trim() || matchedIgPost?.permalink || null,
          ig_post_id: igPostId || matchedIgPost?.post_id || null,
          notes: notes.trim() || null,
        },
        editingScript?.id
      );
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Gagal menyimpan naskah.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {editingScript ? 'Ubah Naskah & Jadwal' : 'Naskah Konten Baru'}
            </h3>
            <p className="text-xs text-slate-500">
              Atur tanggal shooting, tulis naskah TikTok, dan hubungkan ke Laporan IG.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 text-lg"
            aria-label="Tutup"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Judul Naskah *">
                <TextInput
                  placeholder="cth: Naskah A — Cara kerja KV Cache pada LLM"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  autoFocus
                />
              </Field>
            </div>
            <Field label="Akun Target">
              <TextInput
                placeholder="cth: @cumangitucom"
                value={targetAccount}
                onChange={(e) => setTargetAccount(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Tanggal Shooting">
              <TextInput
                type="date"
                value={shootDate}
                onChange={(e) => setShootDate(e.target.value)}
              />
            </Field>
            <Field label="Status Produksi">
              <SelectInput
                value={status}
                onChange={(e) => setStatus(e.target.value as ScriptStatus)}
              >
                {Object.entries(SCRIPT_STATUS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>

          <Field label="Hook (3 Detik Pertama)">
            <TextInput
              placeholder="Kalimat pembuka yang menahan audiens agar tidak scroll..."
              value={hook}
              onChange={(e) => setHook(e.target.value)}
            />
          </Field>

          <Field label="Isi Naskah TikTok / Reels">
            <TextArea
              rows={5}
              placeholder="Tulis poin pembicaraan, adegan visual, atau skrip lengkap di sini..."
              value={scriptBody}
              onChange={(e) => setScriptBody(e.target.value)}
            />
          </Field>

          <Field label="Call to Action (CTA)">
            <TextInput
              placeholder="cth: Simpan video ini & tulis pertanyaan di kolom komentar"
              value={cta}
              onChange={(e) => setCta(e.target.value)}
            />
          </Field>

          {/* Bagian Link TikTok & Sinkronisasi Laporan IG */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Link Postingan & Sinkronisasi Laporan IG
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Field label="Link Postingan TikTok">
                  <TextInput
                    placeholder="https://www.tiktok.com/@username/video/..."
                    value={tiktokUrl}
                    onChange={(e) => setTiktokUrl(e.target.value)}
                    inputMode="url"
                  />
                </Field>
              </div>
              <Field label="Views TikTok (Opsional)">
                <TextInput
                  type="number"
                  min="0"
                  value={tiktokViews}
                  onChange={(e) => setTiktokViews(e.target.value)}
                />
              </Field>
            </div>

            {igPosts.length > 0 && (
              <Field
                label="Pilih dari Laporan IG (Otomatis Sinkron Views)"
                hint="Memilih postingan dari Lap. IG otomatis mengisi link IG & menyinkronkan jumlah tayangan."
              >
                <div className="space-y-1.5">
                  {igPosts.length > 8 && (
                    <TextInput
                      placeholder="Cari judul atau @username di Lap. IG..."
                      value={igSearch}
                      onChange={(e) => setIgSearch(e.target.value)}
                      className="py-1.5 text-xs"
                    />
                  )}
                  <SelectInput
                    value={matchedIgPost?.post_id ?? ''}
                    onChange={(e) => handleSelectIgPost(e.target.value)}
                  >
                    <option value="">-- Belum dihubungkan ke Laporan IG --</option>
                    {filteredIgPosts.map((p) => (
                      <option key={p.post_id} value={p.post_id}>
                        @{p.username} · {p.title.slice(0, 52)} ({formatDotNumber(p.views)} views)
                      </option>
                    ))}
                  </SelectInput>
                </div>
              </Field>
            )}

            <Field label="Atau Tempel Link Postingan Instagram">
              <TextInput
                placeholder="https://www.instagram.com/reel/..."
                value={igPermalink}
                onChange={(e) => {
                  setIgPermalink(e.target.value);
                  setIgPostId('');
                }}
                inputMode="url"
              />
            </Field>

            {matchedIgPost && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-800">
                    Tersinkronisasi dengan Lap. IG (@{matchedIgPost.username})
                  </span>
                  <span className="font-bold tabular-nums text-indigo-700">
                    {formatDotNumber(matchedIgPost.views)} Tayangan
                  </span>
                </div>
                <p className="text-slate-700 truncate">{matchedIgPost.title}</p>
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Jangkauan: {formatDotNumber(matchedIgPost.reach)} · ERR: {matchedIgPost.errPercent}% · Suka:{' '}
                  {formatDotNumber(matchedIgPost.likes)} · Save: {formatDotNumber(matchedIgPost.saves)}
                </p>
              </div>
            )}
          </div>

          <Field label="Catatan Produksi (Opsional)">
            <TextInput
              placeholder="Properti, lokasi shooting, atau catatan editing..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>

          {err && <p className="text-xs font-medium text-rose-600">{err}</p>}

          <div className="flex gap-2.5 pt-3 border-t border-slate-100">
            <SecondaryButton type="button" onClick={onClose} className="flex-1" disabled={busy}>
              Batal
            </SecondaryButton>
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? 'Menyimpan...' : editingScript ? 'Simpan Perubahan' : 'Simpan Naskah'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
