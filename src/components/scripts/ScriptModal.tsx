import { useEffect, useMemo, useState } from 'react';
import { formatDotNumber } from '../../lib/igCsvParser';
import { findMatchingIgPost } from '../../services/scripts';
import { todayJakartaISO } from '../../lib/time';
import type { IgPostItem } from '../../types/lapIg';
import type { ContentScript, ContentScriptInput, ScriptStatus } from '../../types/scripts';
import { SCRIPT_STATUS_LABELS } from '../../types/scripts';
import { Button, Field, SecondaryButton, SelectInput, TextArea, TextInput } from '../ui';

export type ScriptModalTab = 'script' | 'schedule' | 'publish';

interface ScriptModalProps {
  isOpen: boolean;
  editingScript: ContentScript | null;
  initialTab?: ScriptModalTab;
  igPosts: IgPostItem[];
  onClose: () => void;
  onSave: (input: ContentScriptInput, editingId?: string) => Promise<void>;
}

export function ScriptModal({
  isOpen,
  editingScript,
  initialTab = 'script',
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
  const [igPostId, setIgPostId] = useState('');
  const [activeTab, setActiveTab] = useState<ScriptModalTab>('script');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErr('');
    setActiveTab(initialTab);
    if (editingScript) {
      setTitle(editingScript.title);
      setTargetAccount(editingScript.target_account || '');
      setShootDate(editingScript.shoot_date || '');
      setStatus(editingScript.status);
      setHook(editingScript.hook || '');
      setScriptBody(editingScript.script_body || '');
      setCta(editingScript.cta || '');
      setIgPostId(editingScript.ig_post_id || '');
    } else {
      setTitle('');
      setTargetAccount('');
      setShootDate(todayJakartaISO());
      setStatus('draft');
      setHook('');
      setScriptBody('');
      setCta('');
      setIgPostId('');
    }
  }, [isOpen, editingScript, initialTab]);

  const matchedIgPost = useMemo(
    () =>
      findMatchingIgPost(
        { ig_post_id: igPostId || null, title },
        igPosts
      ),
    [igPostId, title, igPosts]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!title.trim()) {
      setErr('Judul naskah wajib diisi.');
      setActiveTab('script');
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
          ig_post_id: igPostId || matchedIgPost?.post_id || null,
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
        <div className="sticky top-0 z-10 border-b border-slate-100 bg-white px-6 pt-4 pb-3 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {editingScript ? 'Ubah Naskah' : 'Naskah Konten Baru'}
              </h3>
              <p className="text-xs text-slate-500">
                Tulis judul dan naskah dulu, lalu lanjutkan ke jadwal atau publish kapan saja.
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

          {/* Tab Alur Lanjutan */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('script')}
              className={`rounded-lg px-2.5 py-2 transition text-center ${
                activeTab === 'script'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1. Naskah
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className={`rounded-lg px-2.5 py-2 transition text-center ${
                activeTab === 'schedule'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2. Jadwal & Hook
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('publish')}
              className={`rounded-lg px-2.5 py-2 transition text-center flex items-center justify-center gap-1.5 ${
                activeTab === 'publish'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>3. Publish</span>
              {matchedIgPost && (
                <span className="h-2 w-2 rounded-full bg-emerald-500" title="Tersinkron Lap. IG" />
              )}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {activeTab === 'script' && (
            <>
              <Field label="Judul Naskah *">
                <TextInput
                  placeholder="cth: Naskah A — Cara kerja KV Cache pada LLM"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  autoFocus
                />
              </Field>

              <Field label="Isi Naskah">
                <TextArea
                  rows={8}
                  placeholder="Tulis skrip, poin pembicaraan, atau alur adegan di sini..."
                  value={scriptBody}
                  onChange={(e) => setScriptBody(e.target.value)}
                />
              </Field>
            </>
          )}

          {activeTab === 'schedule' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <Field label="Akun Target">
                  <TextInput
                    placeholder="cth: @cumangitucom"
                    value={targetAccount}
                    onChange={(e) => setTargetAccount(e.target.value)}
                  />
                </Field>
              </div>

              <Field label="Hook (3 Detik Pertama)">
                <TextInput
                  placeholder="Kalimat pembuka yang menahan audiens agar tidak scroll..."
                  value={hook}
                  onChange={(e) => setHook(e.target.value)}
                />
              </Field>

              <Field label="Call to Action (CTA)">
                <TextInput
                  placeholder="cth: Simpan video ini & tulis pertanyaan di kolom komentar"
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                />
              </Field>
            </div>
          )}

          {activeTab === 'publish' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Status Publikasi</p>
                  <p className="text-[11px] text-slate-500">
                    Ubah ke &ldquo;Sudah Tayang&rdquo; setelah konten dipublikasikan.
                  </p>
                </div>
                <SelectInput
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ScriptStatus)}
                  className="py-1.5 text-xs w-40"
                >
                  {Object.entries(SCRIPT_STATUS_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </SelectInput>
              </div>

              {matchedIgPost ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-800">
                      Otomatis Terdeteksi di Lap. IG (@{matchedIgPost.username})
                    </span>
                    <span className="font-bold tabular-nums text-indigo-700">
                      {formatDotNumber(matchedIgPost.views)} Tayangan
                    </span>
                  </div>
                  <p className="text-slate-700">{matchedIgPost.title}</p>
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    Jangkauan: {formatDotNumber(matchedIgPost.reach)} · ERR: {matchedIgPost.errPercent}% · Suka:{' '}
                    {formatDotNumber(matchedIgPost.likes)} · Save: {formatDotNumber(matchedIgPost.saves)}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-600">
                  Link dan jumlah tayangan akan diambil otomatis dari <strong>Laporan IG</strong> saat data postingan dengan judul yang sesuai sudah masuk di menu Lap. IG.
                </div>
              )}
            </div>
          )}

          {err && <p className="text-xs font-medium text-rose-600">{err}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <SecondaryButton type="button" onClick={onClose} disabled={busy}>
              Batal
            </SecondaryButton>

            <div className="flex items-center gap-2">
              {activeTab === 'script' && (
                <SecondaryButton
                  type="button"
                  onClick={() => setActiveTab('schedule')}
                  disabled={busy}
                >
                  Lanjut: Jadwal →
                </SecondaryButton>
              )}
              {activeTab === 'schedule' && (
                <SecondaryButton
                  type="button"
                  onClick={() => setActiveTab('publish')}
                  disabled={busy}
                >
                  Lanjut: Publish →
                </SecondaryButton>
              )}
              <Button type="submit" disabled={busy}>
                {busy ? 'Menyimpan...' : editingScript ? 'Simpan Perubahan' : 'Simpan Naskah'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
