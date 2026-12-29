import { useRef, useState } from 'react';
import type { BkdPeriod } from '../../types/bkd';
import { useToast } from '../../hooks/useToast';
import { Button, Card, Field, SecondaryButton, TextInput } from '../ui';

interface BkdSettingsTabProps {
  period: BkdPeriod;
  periods: BkdPeriod[];
  onSelectPeriod: (periodId: string) => void;
  onUpdatePeriod: (
    patch: Partial<Pick<BkdPeriod, 'name' | 'semester_year' | 'drive_internal_url' | 'drive_sister_url'>>
  ) => Promise<void>;
  onCreatePeriod: (input: { name: string; semester_year: number }) => Promise<void>;
  onSeedPresets: () => Promise<void>;
  onSeedAuditedDrive: () => Promise<void>;
  onImportMysimlizCsv: (csvText: string) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
}

export function BkdSettingsTab({
  period,
  periods,
  onSelectPeriod,
  onUpdatePeriod,
  onCreatePeriod,
  onSeedPresets,
  onSeedAuditedDrive,
  onImportMysimlizCsv,
  onExportBackup,
  onImportBackup,
}: BkdSettingsTabProps) {
  const { push } = useToast();
  const backupFileRef = useRef<HTMLInputElement>(null);
  const mysimlizFileRef = useRef<HTMLInputElement>(null);
  const [mysimlizText, setMysimlizText] = useState('');
  const [showMysimliz, setShowMysimliz] = useState(false);

  const [name, setName] = useState(period.name);
  const [year, setYear] = useState(String(period.semester_year));
  const [internalUrl, setInternalUrl] = useState(period.drive_internal_url);
  const [sisterUrl, setSisterUrl] = useState(period.drive_sister_url);
  const [saving, setSaving] = useState(false);

  const [newName, setNewName] = useState('');
  const [newYear, setNewYear] = useState(String(period.semester_year + 1));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdatePeriod({
        name: name.trim() || period.name,
        semester_year: Number(year) || period.semester_year,
        drive_internal_url: internalUrl.trim(),
        drive_sister_url: sisterUrl.trim(),
      });
      push('Pengaturan periode & URL Google Drive disimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Pengaturan Periode Aktif & Link Google Drive */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Pengaturan Periode &amp; Sumber Google Drive
          </h2>
          <p className="text-xs text-slate-500">
            Konfigurasi periode aktif serta tautan folder Google Drive BKD Internal BSI dan BKD SISTER.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nama Periode Semester">
              <TextInput
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="cth: 2026/2027 Ganjil"
              />
            </Field>
            <Field label="Tahun Standar Penamaan File">
              <TextInput
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="2026"
              />
            </Field>
          </div>

          <Field label="URL Folder Google Drive · BKD Internal BSI">
            <TextInput
              value={internalUrl}
              onChange={(e) => setInternalUrl(e.target.value)}
              inputMode="url"
            />
          </Field>

          <Field label="URL Folder Google Drive · BKD SISTER">
            <TextInput
              value={sisterUrl}
              onChange={(e) => setSisterUrl(e.target.value)}
              inputMode="url"
            />
          </Field>

          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={saving} className="py-2 px-4 text-xs">
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Tambah / Pindah Periode Semester */}
      <Card className="p-5 space-y-3.5 text-xs">
        <h3 className="text-sm font-bold text-slate-900">Daftar Periode BKD</h3>
        <div className="flex flex-wrap gap-2">
          {periods.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onSelectPeriod(p.id);
                setName(p.name);
                setYear(String(p.semester_year));
                setInternalUrl(p.drive_internal_url);
                setSisterUrl(p.drive_sister_url);
              }}
              className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
                p.id === period.id
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {p.name} ({p.semester_year})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
          <TextInput
            placeholder="Periode baru (mis. 2026/2027 Genap)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="py-1.5 text-xs"
          />
          <TextInput
            type="number"
            placeholder="Tahun (mis. 2027)"
            value={newYear}
            onChange={(e) => setNewYear(e.target.value)}
            className="py-1.5 text-xs"
          />
          <SecondaryButton
            type="button"
            onClick={async () => {
              if (!newName.trim()) return;
              await onCreatePeriod({
                name: newName.trim(),
                semester_year: Number(newYear) || 2026,
              });
              setNewName('');
            }}
            className="py-1.5 px-3 text-xs"
          >
            + Buat Periode Baru
          </SecondaryButton>
        </div>
      </Card>

      {/* Template Master Aktivitas & Backup JSON */}
      <Card className="p-5 space-y-3 text-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Template Master Aktivitas &amp; Cadangan Data (Backup)
        </h3>
        <p className="text-slate-500">
          Muat contoh aktivitas Bidang A–D untuk Internal BSI &amp; SISTER, atau ekspor/impor seluruh data BKD ke file JSON sebagai cadangan lokal.
        </p>

        <input
          ref={backupFileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const text = await f.text();
            onImportBackup(text);
          }}
        />
        <input
          ref={mysimlizFileRef}
          type="file"
          accept=".csv,text/csv,.txt"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const text = await f.text();
            await onImportMysimlizCsv(text);
          }}
        />

        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="button"
            onClick={onSeedAuditedDrive}
            className="py-2 px-3.5 text-xs"
          >
            Muat Hasil Audit Google Drive
          </Button>
          <SecondaryButton
            type="button"
            onClick={() => setShowMysimliz((v) => !v)}
            className="py-2 px-3.5 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
          >
            {showMysimliz ? 'Tutup Impor MySIMLIZ' : 'Impor CSV MySIMLIZ (SAyS)'}
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={onSeedPresets}
            className="py-2 px-3.5 text-xs"
          >
            + Template Aktivitas Dosen (A–D)
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={onExportBackup}
            className="py-2 px-3.5 text-xs"
          >
            Ekspor Backup JSON
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={() => backupFileRef.current?.click()}
            className="py-2 px-3.5 text-xs"
          >
            Impor Backup JSON
          </SecondaryButton>
        </div>

        {showMysimliz && (
          <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
            <p className="text-[11px] font-semibold text-emerald-900">
              Tempel/pilih CSV MySIMLIZ (SAyS) atau CSV Bidang A-D (kolom: periode, Jenis, Deskripsi, opsional Bidang). Data otomatis dipisah per tahun &amp; semester.
            </p>
            <textarea
              rows={5}
              value={mysimlizText}
              onChange={(e) => setMysimlizText(e.target.value)}
              placeholder={`"#","periode","Prodi","Jenis","Deskripsi","File"\n"1","2025-2026 Genap",...`}
              className="w-full rounded-lg border border-slate-300 bg-white p-2 text-[11px] font-mono"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!mysimlizText.trim()}
                onClick={async () => {
                  await onImportMysimlizCsv(mysimlizText);
                  setMysimlizText('');
                  setShowMysimliz(false);
                }}
                className="py-1.5 px-3 text-xs"
              >
                Impor &amp; Pisah per Semester
              </Button>
              <SecondaryButton
                type="button"
                onClick={() => mysimlizFileRef.current?.click()}
                className="py-1.5 px-3 text-xs"
              >
                Pilih File CSV
              </SecondaryButton>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
