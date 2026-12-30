import { useEffect, useMemo, useState } from 'react';
import { formatDotNumber } from '../../lib/igCsvParser';
import { isValidUrl, todayJakartaISO } from '../../lib/time';
import { findMatchingIgPost, formatScriptForAi } from '../../services/scripts';
import type { IgPostItem } from '../../types/lapIg';
import type {
  ActiveScriptStatus,
  ContentScript,
  ContentScriptInput,
} from '../../types/scripts';
import { ACTIVE_SCRIPT_STATUS_OPTIONS } from '../../types/scripts';
import { IgThumbnail } from '../lap-ig/IgThumbnail';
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
  const [scriptBody, setScriptBody] = useState('');
  const [visualReference, setVisualReference] = useState('');
  const [igPermalink, setIgPermalink] = useState('');
  const [shootDate, setShootDate] = useState(todayJakartaISO());
  const [status, setStatus] = useState<ActiveScriptStatus>('ready_shoot');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copiedAi, setCopiedAi] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErr('');
    setCopiedAi(false);
    if (editingScript) {
      setTitle(editingScript.title);
      setScriptBody(editingScript.script_body || '');
      setVisualReference(editingScript.visual_reference || '');
      setIgPermalink(editingScript.ig_permalink || '');
      setShootDate(editingScript.shoot_date || '');
      const normalizedStatus: ActiveScriptStatus =
        editingScript.status === 'published' || Boolean(editingScript.ig_permalink?.trim())
          ? 'published'
          : 'ready_shoot';
      setStatus(normalizedStatus);
    } else {
      setTitle('');
      setScriptBody('');
      setVisualReference('');
      setIgPermalink('');
      setShootDate(todayJakartaISO());
      setStatus('ready_shoot');
    }
  }, [isOpen, editingScript]);

  const matchedIgPost = useMemo(
    () =>
      findMatchingIgPost(
        {
          ig_post_id: editingScript?.ig_post_id || null,
          ig_permalink: igPermalink.trim() || null,
          title,
        },
        igPosts
      ),
    [editingScript?.ig_post_id, igPermalink, title, igPosts]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!title.trim()) {
      setErr('Judul naskah wajib diisi.');
      return;
    }
    const cleanLink = igPermalink.trim();
    if (cleanLink && !isValidUrl(cleanLink)) {
      setErr('Link Instagram tidak valid. Gunakan awalan http:// atau https://');
      return;
    }

    setBusy(true);
    try {
      const nextStatus: ActiveScriptStatus = cleanLink ? 'published' : status;

      await onSave(
        {
          title: title.trim(),
          target_account: matchedIgPost?.username ? `@${matchedIgPost.username}` : editingScript?.target_account || null,
          hook: editingScript?.hook || null,
          script_body: scriptBody.trim(),
          visual_reference: visualReference.trim() || null,
          cta: editingScript?.cta || null,
          shoot_date: shootDate || null,
          status: nextStatus,
          ig_permalink: cleanLink || matchedIgPost?.permalink || null,
          ig_post_id: matchedIgPost?.post_id || null,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-3 sm:p-3 sm:p-4">
      <div className="w-full max-w-4xl max-h-[94vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {editingScript ? 'Ubah Naskah' : 'Naskah Baru'}
            </h3>
            <p className="text-xs text-slate-500">
              Tulis naskah, lalu tempel link IG untuk menarik views & insight dari Lap. IG.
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
          <Field label="Judul Naskah *">
            <TextInput
              placeholder="cth: Cara kerja KV Cache pada LLM"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </Field>

          <div className="grid gap-4 lg:grid-cols-2">
            <Field label="Isi Naskah">
              <TextArea
                rows={16}
                placeholder="Tulis skrip atau poin pembicaraan di sini..."
                value={scriptBody}
                onChange={(e) => setScriptBody(e.target.value)}
                className="min-h-[320px] leading-relaxed"
              />
            </Field>

            <Field
              label="Acuan Visualisasi (Teks untuk AI - Opsional)"
              hint="Tulis arahan visual, scene, diagram, atau gaya animasi dalam bentuk teks agar siap disalin ke AI."
            >
              <TextArea
                rows={16}
                placeholder="cth: Scene 1 (0-3 dtk): Tampilkan teks besar + diagram alur token. Gaya visual: bersih, kontras tinggi, animasi panah bertahap..."
                value={visualReference}
                onChange={(e) => setVisualReference(e.target.value)}
                className="min-h-[320px] leading-relaxed"
              />
            </Field>
          </div>

          {(title.trim() || scriptBody.trim() || visualReference.trim()) && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-3 py-2">
              <span className="text-[11px] text-slate-600">
                Salin gabungan judul, isi naskah, dan acuan visualisasi siap tempel ke AI.
              </span>
              <button
                type="button"
                onClick={() => {
                  const text = formatScriptForAi({
                    title,
                    hook: editingScript?.hook || null,
                    script_body: scriptBody,
                    cta: editingScript?.cta || null,
                    visual_reference: visualReference,
                  });
                  navigator.clipboard.writeText(text).then(() => {
                    setCopiedAi(true);
                    setTimeout(() => setCopiedAi(false), 1500);
                  });
                }}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  copiedAi
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                {copiedAi ? 'Disalin' : 'Salin ke AI'}
              </button>
            </div>
          )}

          <Field
            label="Link Postingan IG (Opsional)"
            hint="Jika link cocok dengan data di Lap. IG, views dan insight lainnya otomatis tampil."
          >
            <TextInput
              placeholder="https://www.instagram.com/reel/..."
              value={igPermalink}
              onChange={(e) => setIgPermalink(e.target.value)}
              inputMode="url"
            />
          </Field>

          {matchedIgPost && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-2">
              <div className="flex items-start gap-2.5">
                <IgThumbnail
                  shortcode={matchedIgPost.shortcode}
                  postType={matchedIgPost.post_type}
                  title={matchedIgPost.title}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-800">
                      Tersinkron Lap. IG (@{matchedIgPost.username})
                    </span>
                    <span className="font-bold tabular-nums text-indigo-700 shrink-0">
                      {formatDotNumber(matchedIgPost.views)} views
                    </span>
                  </div>
                  <p className="text-slate-700 truncate mt-0.5">{matchedIgPost.title}</p>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1.5 border-t border-emerald-200/70 text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-500 block">Jangkauan</span>
                  <span className="font-semibold text-slate-800">
                    {formatDotNumber(matchedIgPost.reach)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">ERR</span>
                  <span className="font-semibold text-amber-700">{matchedIgPost.errPercent}%</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Suka</span>
                  <span className="font-semibold text-slate-800">
                    {formatDotNumber(matchedIgPost.likes)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Simpan</span>
                  <span className="font-semibold text-slate-800">
                    {formatDotNumber(matchedIgPost.saves)}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <Field label="Status">
              <SelectInput
                value={status}
                onChange={(e) => setStatus(e.target.value as ActiveScriptStatus)}
              >
                {ACTIVE_SCRIPT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Tanggal Shooting (Opsional)">
              <TextInput
                type="date"
                value={shootDate}
                onChange={(e) => setShootDate(e.target.value)}
              />
            </Field>
          </div>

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
