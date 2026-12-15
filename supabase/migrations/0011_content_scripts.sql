-- OutputLab 0011 — Naskah Konten TikTok & Sinkronisasi Laporan IG
-- Menyimpan naskah, tanggal shooting, link postingan TikTok & IG, serta relasi ke post_id di instagram_posts.

create table if not exists public.content_scripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  target_account varchar(100),
  hook text,
  script_body text not null default '',
  cta text,
  shoot_date date,
  status varchar(24) not null default 'draft'
    check (status in ('draft', 'ready_shoot', 'shot', 'published')),
  tiktok_url text,
  tiktok_views integer not null default 0,
  ig_permalink text,
  ig_post_id varchar(64),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_content_scripts_updated on public.content_scripts;
create trigger trg_content_scripts_updated
  before update on public.content_scripts
  for each row execute function public.handle_updated_at();

create index if not exists idx_content_scripts_user_shoot
  on public.content_scripts(user_id, shoot_date desc);
create index if not exists idx_content_scripts_user_status
  on public.content_scripts(user_id, status);

alter table public.content_scripts enable row level security;

drop policy if exists "content_scripts_owner_all" on public.content_scripts;
create policy "content_scripts_owner_all" on public.content_scripts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
