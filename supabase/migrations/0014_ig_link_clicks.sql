-- OutputLab 0014 — Data Funnel Harian Instagram (Link clicks.csv & Interactions.csv)
-- Menyimpan jumlah klik link & content interactions harian hasil ekspor Meta Business Suite.

create table if not exists public.ig_link_clicks (
  user_id uuid not null references auth.users(id) on delete cascade,
  date_key varchar(10) not null,
  month_key varchar(7) not null,
  month_label varchar(20) not null,
  clicks integer not null default 0,
  interactions integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, date_key)
);

-- Aman dijalankan ulang jika tabel sudah dibuat sebelumnya tanpa kolom interactions
alter table public.ig_link_clicks
  add column if not exists interactions integer not null default 0;

drop trigger if exists trg_ig_link_clicks_updated on public.ig_link_clicks;
create trigger trg_ig_link_clicks_updated
  before update on public.ig_link_clicks
  for each row execute function public.handle_updated_at();

create index if not exists idx_ig_link_clicks_user_month
  on public.ig_link_clicks(user_id, month_key desc);

alter table public.ig_link_clicks enable row level security;

drop policy if exists "ig_link_clicks_owner_all" on public.ig_link_clicks;
create policy "ig_link_clicks_owner_all" on public.ig_link_clicks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
