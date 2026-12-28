-- OutputLab 0015 — Content Funnel & Editorial Pipeline (Note-to-Signal Studio)
-- Menambah lapisan pipeline/audit/editorial untuk sumber yang sudah ada:
-- - diary_storyworthy -> public.diaries
-- - learning_note      -> public.learning_notes (+ konteks public.learning_items)
-- Tidak ada perubahan destruktif pada tabel existing.

create extension if not exists "pgcrypto";

-- ============ ENUMS ============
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

-- ============ content_pipeline_items ============
-- Satu baris per sumber yang masuk funnel (atau per chunk catatan belajar).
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

-- ============ content_note_audits ============
-- Hasil audit 5W1H (1..n per item; gunakan yang terbaru).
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

-- ============ content_prompts ============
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

-- ============ content_drafts ============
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

-- ============ content_publications ============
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

-- ============ updated_at triggers ============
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

-- ============ Indexes ============
create index if not exists idx_content_pipeline_user_status on public.content_pipeline_items(user_id, status);
create index if not exists idx_content_pipeline_user_source on public.content_pipeline_items(user_id, source_type);
create index if not exists idx_content_pipeline_diary on public.content_pipeline_items(diary_id);
create index if not exists idx_content_pipeline_learning_note on public.content_pipeline_items(learning_note_id);
create index if not exists idx_content_note_audits_item on public.content_note_audits(pipeline_item_id, audited_at desc);
create index if not exists idx_content_prompts_item on public.content_prompts(pipeline_item_id);
create index if not exists idx_content_drafts_item on public.content_drafts(pipeline_item_id);
create index if not exists idx_content_publications_draft on public.content_publications(draft_id);

-- ============ RLS ============
alter table public.content_pipeline_items enable row level security;
alter table public.content_note_audits enable row level security;
alter table public.content_prompts enable row level security;
alter table public.content_drafts enable row level security;
alter table public.content_publications enable row level security;

drop policy if exists "content_pipeline_items_owner_all" on public.content_pipeline_items;
create policy "content_pipeline_items_owner_all" on public.content_pipeline_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "content_note_audits_owner_all" on public.content_note_audits;
create policy "content_note_audits_owner_all" on public.content_note_audits
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "content_prompts_owner_all" on public.content_prompts;
create policy "content_prompts_owner_all" on public.content_prompts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "content_drafts_owner_all" on public.content_drafts;
create policy "content_drafts_owner_all" on public.content_drafts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "content_publications_owner_all" on public.content_publications;
create policy "content_publications_owner_all" on public.content_publications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
