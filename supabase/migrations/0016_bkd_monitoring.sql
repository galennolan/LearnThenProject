-- OutputLab 0016 — Monitoring BKD (BKD Internal BSI & BKD SISTER)
-- Memadatkan 12 entitas konseptual BKD menjadi 4 tabel utama ber-RLS penuh & idempoten:
-- 1. bkd_periods          (periode semester + URL folder Google Drive Internal BSI & SISTER)
-- 2. bkd_entries          (aktivitas independen per versi BKD + syarat penugasan/kinerja + log verifikasi)
-- 3. bkd_documents        (inventarisasi dokumen Google Drive + standardisasi nama + riwayat rename)
-- 4. bkd_entry_documents  (relasi many-to-many dokumen <-> aktivitas lintas versi tanpa duplikasi file)

create extension if not exists "pgcrypto";

-- ============ 1. bkd_periods ============
create table if not exists public.bkd_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  semester_year integer not null default 2026,
  drive_internal_url text not null default 'https://drive.google.com/drive/u/0/folders/1xhvrv5A0RHbQKFohXd32XaAFycqf2OMW',
  drive_sister_url text not null default 'https://drive.google.com/drive/folders/1YNrF0P4wqkLtr-nF2f2_CaXfFHLZ6Jg3?usp=sharing',
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ 2. bkd_entries ============
create table if not exists public.bkd_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_id uuid not null references public.bkd_periods(id) on delete cascade,
  version varchar(24) not null check (version in ('internal_bsi', 'sister')),
  field char(1) not null check (field in ('A', 'B', 'C', 'D')),
  subcategory text not null default '',
  title text not null,
  description text,
  class_or_ref_code text,
  public_url text,
  equivalence_key text,
  status varchar(28) not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'waiting_evidence', 'needs_verification', 'complete', 'not_required')),
  requirements jsonb not null default '[]'::jsonb,
  notes text,
  verification_logs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ 3. bkd_documents ============
create table if not exists public.bkd_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_id uuid not null references public.bkd_periods(id) on delete cascade,
  source_folder varchar(24) not null default 'internal_bsi'
    check (source_folder in ('internal_bsi', 'sister', 'shared')),
  original_name text not null,
  recommended_name text not null default '',
  standard_name text,
  rename_status varchar(24) not null default 'draft'
    check (rename_status in ('draft', 'approved', 'applied')),
  drive_file_id text,
  drive_url text not null default '',
  file_format varchar(16) not null default 'PDF',
  size_label text,
  doc_date varchar(20),
  valid_until varchar(20),
  field char(1) check (field in ('A', 'B', 'C', 'D')),
  subcategory text,
  activity_hint text,
  audit_status varchar(32) not null default 'unclassified'
    check (audit_status in ('identified', 'needs_check', 'unclassified', 'potential_duplicate', 'inaccessible')),
  verification_status varchar(24) not null default 'needs_verification'
    check (verification_status in ('verified', 'needs_verification', 'rejected')),
  notes text,
  rename_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ 4. bkd_entry_documents ============
create table if not exists public.bkd_entry_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid not null references public.bkd_entries(id) on delete cascade,
  document_id uuid not null references public.bkd_documents(id) on delete cascade,
  evidence_kind varchar(24) not null default 'kinerja'
    check (evidence_kind in ('penugasan', 'kinerja', 'pendukung')),
  created_at timestamptz not null default now(),
  unique (entry_id, document_id, evidence_kind)
);

-- ============ Triggers ============
drop trigger if exists trg_bkd_periods_updated on public.bkd_periods;
create trigger trg_bkd_periods_updated
  before update on public.bkd_periods
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_bkd_entries_updated on public.bkd_entries;
create trigger trg_bkd_entries_updated
  before update on public.bkd_entries
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_bkd_documents_updated on public.bkd_documents;
create trigger trg_bkd_documents_updated
  before update on public.bkd_documents
  for each row execute function public.handle_updated_at();

-- ============ Indexes ============
create index if not exists idx_bkd_periods_user on public.bkd_periods(user_id, created_at desc);
create index if not exists idx_bkd_entries_period_ver on public.bkd_entries(user_id, period_id, version, field);
create index if not exists idx_bkd_documents_period on public.bkd_documents(user_id, period_id, source_folder);
create index if not exists idx_bkd_entry_docs_entry on public.bkd_entry_documents(user_id, entry_id);
create index if not exists idx_bkd_entry_docs_doc on public.bkd_entry_documents(user_id, document_id);

-- ============ RLS ============
alter table public.bkd_periods enable row level security;
alter table public.bkd_entries enable row level security;
alter table public.bkd_documents enable row level security;
alter table public.bkd_entry_documents enable row level security;

drop policy if exists "bkd_periods_owner_all" on public.bkd_periods;
create policy "bkd_periods_owner_all" on public.bkd_periods
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "bkd_entries_owner_all" on public.bkd_entries;
create policy "bkd_entries_owner_all" on public.bkd_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "bkd_documents_owner_all" on public.bkd_documents;
create policy "bkd_documents_owner_all" on public.bkd_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "bkd_entry_documents_owner_all" on public.bkd_entry_documents;
create policy "bkd_entry_documents_owner_all" on public.bkd_entry_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
