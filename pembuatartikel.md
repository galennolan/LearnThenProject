# PRD: Content Funnel & Editorial Pipeline (5W1H Audit Studio)

## 1. Ringkasan Produk
- **Nama Produk:** Note-to-Signal Studio
- **Tujuan:** Mengubah dua sumber catatan yang sudah ada di database (**Diary Storyworthy** dan **Catatan Belajar**) menjadi naskah terverifikasi melalui sistem editorial funnel dengan quality gate berbasis **5W1H**, kritik kelemahan, rekomendasi prompt (Blog Story vs Berita Portal), personalisasi, dan **Posting Hub**.
- **Target Pengguna:** Solo creator, penulis, dosen/praktisi, atau pengelola kanal edukasi/produk yang membutuhkan filter kualitas sebelum publikasi.
- **Prinsip Integrasi:** Fitur ini **tidak membuat tabel sumber baru**. Sumber konten memakai tabel yang sudah ada (`public.diaries`, `public.learning_notes` + `public.learning_items`). Tabel baru hanya untuk lapisan pipeline/audit/editorial.

## 2. Sumber Data & Perbedaan Perlakuan (Sesuai Database Existing)

### A. Diary Storyworthy (`source_type = 'diary_storyworthy'`)
- **Tabel sumber:** `public.diaries` (sudah ada, migrasi `0007_diaries.sql`).
- **Kolom yang dipakai:**
  - `id` (uuid, PK)
  - `user_id` (uuid, owner)
  - `entry_date` (date) -> konteks **When**
  - `content` (text) -> bahan utama audit 5W1H
  - `created_at`, `updated_at`
- **Karakter:** Refleksi personal, momen spesifik, emosi, *turning point*.
- **Fokus 5W1H:** Who, When, Where, What changed (momen perubahan), Why it matters, How (proses/reaksi).
- **Kritik kelemahan khas:** Terlalu abstrak, minim detail sensorik, tidak ada *turning point* atau *takeaway*.
- **Target format utama:** Kisah Blog Reflektif, Esai Personal.
- **Catatan implementasi:** `diaries` belum punya `title`; judul kerja di UI dapat dibentuk dari `entry_date` + cuplikan `content` (mis. "Diary 2026-04-20 — ..."), atau disimpan sebagai snapshot di tabel pipeline.

### B. Catatan Belajar (`source_type = 'learning_note'`)
- **Tabel sumber utama:** `public.learning_notes` (sudah ada, migrasi `0001_outputlab.sql`).
- **Tabel konteks (join):** `public.learning_items` (sudah ada, migrasi `0001_outputlab.sql`).
- **Kolom `learning_notes` yang dipakai:**
  - `id`, `user_id`, `learning_item_id`
  - `understanding` (text, NOT NULL, min 100 char) -> bahan utama audit
  - `critical_comment`, `questions`, `ideas`, `content` (opsional) -> konteks tambahan
  - `created_at`, `updated_at`
- **Kolom `learning_items` yang dipakai sebagai konteks:**
  - `title` -> judul default naskah
  - `topic`, `learning_goal`, `description` -> konteks Why/Who
  - `source_url`, `source_type` (tipe sumber belajar), `status`
- **Karakter:** Materi panjang, konsep, teori, catatan teknis/riset.
- **Fokus 5W1H:** What (konsep inti), Who (audiens/pihak terdampak), Why (relevansi sekarang), Where (domain aplikasi), How (mekanisme), When (momentum/konteks).
- **Kritik kelemahan khas:** Terlalu padat/belum dipecah, klaim tanpa sumber/contoh kasus, minim jembatan ke pembaca umum.
- **Target format utama:** Artikel Tutorial/Analisis Blog, Berita/Opini Portal Online.
- **Catatan implementasi:** Satu `learning_item` bisa punya banyak `learning_notes` (riwayat). Pipeline mengacu ke `learning_note.id` spesifik (snapshot pemahaman pada satu waktu), bukan ke item saja.

## 3. Arsitektur Multi-Agent AI
- **Router & Classifier Agent:** Deteksi `source_type` (`diary_storyworthy` / `learning_note`), ambil teks sumber dari tabel yang sesuai, lakukan pemecahan catatan belajar panjang (*chunking*), identifikasi topik & kandidat format.
- **5W1H Extractor & Critic Agent:** Ekstraksi JSON 5W1H, `completeness_score` (0–100), daftar kelemahan spesifik (`weaknesses[]`), rekomendasi kelayakan (`Layak Blog`, `Layak Berita Portal`, `Perlu Revisi`).
- **Prompt Recommender Agent:** Menghasilkan 2–3 blueprint prompt siap pakai (struktur *Storytelling Blog* vs *Portal News / Piramida Terbalik*).
- **Personalization & Guardrail Agent:** Mengunci fakta inti hasil audit, menerapkan persona/tone/audiens, lalu memberi tanda `publish_ready` tanpa mengubah fakta dasar.

## 4. State Machine / Funnel
`raw` -> `audited` / `needs_info` -> `prompt_selected` -> `personalized` -> `approved` -> `scheduled` / `published`

- Status disimpan pada `public.content_pipeline_items.status`.
- Jika pengguna mengedit fakta inti setelah audit (atau sumber berubah material), status otomatis kembali ke `needs_info` (wajib re-audit).
- `published` dapat disinkronkan dengan keberadaan `published_url`/status di `public.content_publications` atau tautan ke `public.outputs`.

## 5. Spesifikasi Fitur per Tab
### Tab 1: Inbox (Daftar Catatan)
- Counter funnel di header: `Total`, `Audited`, `Layak Naskah`, `Siap Posting`, `Published`.
- Sumber data:
  - Diary: query `public.diaries` milik user.
  - Learning: query `public.learning_notes` join `public.learning_items` milik user.
- Filter sumber (`diary_storyworthy`, `learning_note`) dan status pipeline.
- Aksi: `Analyze with AI` (satuan / batch), `Split Learning Note` (untuk catatan belajar panjang; pecah menjadi beberapa `content_pipeline_items` dengan `chunk_index`).

### Tab 2: 5W1H Audit & Kritik
- Grid 6 kartu 5W1H (Who, What, When, Where, Why, How) + skor kelengkapan.
- Panel kritik kelemahan (bullet actionable).
- Form *Quick Patch* per slot + tombol `Re-audit` (simpan patch sebagai override audit, tidak menimpa sumber asli).
- Badge kelayakan: `Blog Story`, `Portal News`, `Hold / Needs Info`.

### Tab 3: Prompt Studio & Personalisasi
- Kartu rekomendasi prompt (bisa di-copy atau langsung `Generate Draft`).
- Lock panel: `Locked Facts` (read-only dari audit) vs `Personalization` (tone, audiens, hook, CTA).
- Tombol `Approve for Posting` (aktif setelah draft ditinjau).

### Tab 4: Posting Hub
- Hanya menampilkan naskah berstatus `approved`, `scheduled`, `published`.
- Rekomendasi kanal ("Posting di Mana") berdasarkan format & sumber.
- Checklist pra-tayang (judul, ringkasan, verifikasi klaim, link publikasi).
- Saat publish, dapat membuat/menautkan record `public.outputs` (project/output yang sudah ada) agar jejak konten konsisten dengan modul proyek/output existing.

## 6. Skema Database (PostgreSQL / Supabase) — Selaras dengan DB Existing

> **Catatan keselarasan:**
> - Semua tabel baru memakai `user_id uuid references auth.users(id) on delete cascade` + RLS `auth.uid() = user_id` (konsisten dengan migrasi 0001–0014).
> - Timestamp memakai `timestamptz` default `now()`; kolom `updated_at` dipakai trigger `public.handle_updated_at()` yang sudah ada.
> - Sumber **tidak diduplikasi**: diary tetap di `public.diaries`, learning tetap di `public.learning_notes`/`public.learning_items`.
> - Gunakan `create extension if not exists "pgcrypto";` (sudah ada, aman diulang).

```sql
-- Enum pipeline (baru). Menggunakan nama spesifik agar tidak bentrok dengan konsep lain.
do $$ begin
  create type content_source_enum as enum ('diary_storyworthy', 'learning_note');
exception when duplicate_object then null; end $$;

do $$ begin
  create type content_funnel_status_enum as enum (
    'raw',
    'needs_info',
    'audited',
    'prompt_selected',
    'personalized',
    'approved',
    'scheduled',
    'published'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type content_format_enum as enum ('blog_story', 'portal_news');
exception when duplicate_object then null; end $$;

-- 1) Item pipeline: satu baris per sumber yang masuk funnel (atau per chunk).
create table if not exists public.content_pipeline_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type content_source_enum not null,
  diary_id uuid references public.diaries(id) on delete cascade,
  learning_note_id uuid references public.learning_notes(id) on delete cascade,
  -- Snapshot konteks saat masuk funnel (agar audit tetap reproducible walau sumber berubah)
  title text not null,
  raw_snapshot text not null,
  chunk_index int not null default 0 check (chunk_index >= 0),
  status content_funnel_status_enum not null default 'raw',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_pipeline_source_check check (
    (source_type = 'diary_storyworthy' and diary_id is not null and learning_note_id is null)
    or
    (source_type = 'learning_note' and learning_note_id is not null and diary_id is null)
  )
);

-- 2) Hasil audit 5W1H (1..n per item; ambil yang terbaru).
create table if not exists public.content_note_audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pipeline_item_id uuid not null references public.content_pipeline_items(id) on delete cascade,
  who text,
  what text,
  when_context text,
  where_context text,
  why_context text,
  how_context text,
  completeness_score int not null check (completeness_score between 0 and 100),
  weaknesses jsonb not null default '[]'::jsonb,
  recommended_formats content_format_enum[] not null default '{}',
  verdict text not null default 'needs_info' check (verdict in ('approved', 'needs_info')),
  raw_model_response jsonb,
  audited_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 3) Rekomendasi prompt per item.
create table if not exists public.content_prompts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pipeline_item_id uuid not null references public.content_pipeline_items(id) on delete cascade,
  format_type content_format_enum not null,
  angle_title text not null,
  prompt_text text not null,
  is_selected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4) Draft hasil personalisasi.
create table if not exists public.content_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pipeline_item_id uuid not null references public.content_pipeline_items(id) on delete cascade,
  prompt_id uuid references public.content_prompts(id) on delete set null,
  persona_preset text not null default '',
  locked_facts jsonb not null default '{}'::jsonb,
  draft_body text not null,
  is_approved boolean not null default false,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5) Publikasi / penjadwalan.
create table if not exists public.content_publications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  draft_id uuid not null references public.content_drafts(id) on delete cascade,
  channel text not null, -- contoh: blog, linkedin, instagram, newsletter, website
  scheduled_at timestamptz,
  published_url text,
  publish_status text not null default 'draft'
    check (publish_status in ('draft', 'scheduled', 'published', 'failed')),
  output_id uuid references public.outputs(id) on delete set null, -- opsional: tautkan ke modul Output existing
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Trigger updated_at (pakai fungsi existing public.handle_updated_at()).
drop trigger if exists trg_content_pipeline_items_updated on public.content_pipeline_items;
create trigger trg_content_pipeline_items_updated
  before update on public.content_pipeline_items
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_content_prompts_updated on public.content_prompts;
create trigger trg_content_prompts_updated
  before update on public.content_prompts
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_content_drafts_updated on public.content_drafts;
create trigger trg_content_drafts_updated
  before update on public.content_drafts
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_content_publications_updated on public.content_publications;
create trigger trg_content_publications_updated
  before update on public.content_publications
  for each row execute function public.handle_updated_at();

-- Index.
create index if not exists idx_content_pipeline_user_status on public.content_pipeline_items(user_id, status);
create index if not exists idx_content_pipeline_user_source on public.content_pipeline_items(user_id, source_type);
create index if not exists idx_content_pipeline_diary on public.content_pipeline_items(diary_id);
create index if not exists idx_content_pipeline_learning_note on public.content_pipeline_items(learning_note_id);
create index if not exists idx_content_note_audits_item on public.content_note_audits(pipeline_item_id, audited_at desc);
create index if not exists idx_content_prompts_item on public.content_prompts(pipeline_item_id);
create index if not exists idx_content_drafts_item on public.content_drafts(pipeline_item_id);
create index if not exists idx_content_publications_draft on public.content_publications(draft_id);

-- RLS.
alter table public.content_pipeline_items enable row level security;
alter table public.content_note_audits enable row level security;
alter table public.content_prompts enable row level security;
alter table public.content_drafts enable row level security;
alter table public.content_publications enable row level security;

create policy "content_pipeline_items_owner_all" on public.content_pipeline_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "content_note_audits_owner_all" on public.content_note_audits
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "content_prompts_owner_all" on public.content_prompts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "content_drafts_owner_all" on public.content_drafts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "content_publications_owner_all" on public.content_publications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

### 6.1. Catatan Kompatibilitas dengan Tabel Existing
- `public.diaries` **dipakai ulang** sebagai sumber diary (tidak ada tabel diary baru).
- `public.learning_notes` + `public.learning_items` **dipakai ulang** sebagai sumber catatan belajar.
- `public.outputs` dapat ditautkan dari `content_publications.output_id` saat konten benar-benar dipublikasikan, agar modul Jejak/Output/Proyek tetap mendapat data.
- `public.content_scripts` (modul Naskah Konten IG, migrasi 0011) adalah alur berbeda (script -> shoot -> IG). Pipeline ini berfokus pada artikel/blog/portal; bila diperlukan, draft yang lolos bisa diekspor/dikonversi ke `content_scripts` sebagai fitur lanjutan (bukan MVP).
- Tidak ada perubahan skema destruktif pada tabel existing.

## 7. System Prompts Siap Pakai (JSON Contract)
### A. 5W1H Extractor & Critic Prompt
Kamu adalah editor audit konten. Analisis catatan berikut berdasarkan tipe sumbernya:
- diary_storyworthy (sumber: `public.diaries.content`, konteks tanggal: `entry_date`): nilai momen perubahan, detail konkret, emosi, dan pelajaran akhir.
- learning_note (sumber: `public.learning_notes.understanding` + konteks `learning_items.title/topic/learning_goal`): nilai kejelasan konsep, bukti/contoh, relevansi audiens, dan struktur.

Keluarkan HANYA JSON valid dengan schema:
```json
{
  "who": "string|null",
  "what": "string|null",
  "when": "string|null",
  "where": "string|null",
  "why": "string|null",
  "how": "string|null",
  "completeness_score": 0,
  "weaknesses": ["..."],
  "recommended_formats": ["blog_story", "portal_news"],
  "verdict": "approved|needs_info"
}
```

### B. Prompt Recommender (Blog Story vs Portal News)
Berdasarkan JSON 5W1H dan catatan asli, buat 2 rekomendasi prompt:
1. `blog_story`: fokus narasi reflektif, hook emosional, alur masalah -> titik balik -> insight.
2. `portal_news`: fokus piramida terbalik, lead 5W1H padat, konteks publik, kutipan/batasan data.
Sertakan peringatan agar model tidak mengarang fakta di luar slot 5W1H yang terisi.

## 8. Kriteria Keberhasilan MVP
- 100% item di **Posting Hub** berstatus `approved` dan memiliki skor 5W1H minimal 65/100 (atau telah diverifikasi manual).
- Waktu triase per catatan < 30 detik.
- Perbedaan struktur output antara `blog_story` dan `portal_news` konsisten.
- Tidak ada duplikasi data sumber: diary dibaca dari `public.diaries`, learning note dibaca dari `public.learning_notes`.
- Semua tabel pipeline baru lolos RLS (user hanya bisa akses datanya sendiri).

## 9. Rencana Implementasi (Bertahap, Aman)
1. **Migrasi DB**: tambahkan migrasi baru (mis. `0015_content_pipeline.sql`) berisi schema seksi 6; jangan ubah tabel existing.
2. **Service layer**: buat service `contentPipeline` yang membaca sumber dari `diaries` & `learning_notes` lalu menulis ke tabel pipeline.
3. **UI**: tab Inbox/Audit/Prompt/Posting Hub; Inbox menggabungkan dua sumber dengan label asal.
4. **AI integration**: panggil LLM untuk audit & rekomendasi prompt, simpan hasil ke `content_note_audits` / `content_prompts`.
5. **Publish link**: saat publish, opsional buat row `outputs` agar tercatat di ekosistem OutputLab yang sudah ada.
