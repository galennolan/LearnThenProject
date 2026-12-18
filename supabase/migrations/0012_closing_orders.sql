-- OutputLab 0012 — Data Transaksi Closing (Sociabuzz Shop)
-- Menyimpan riwayat closing per transaksi agar konsisten lintas perangkat & terhubung dengan Lap. IG.

create table if not exists public.closing_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_key text not null,
  sold_at timestamptz not null,
  sold_wib_display text not null,
  sold_date_key varchar(10) not null,
  sold_month_key varchar(7) not null,
  sold_month_label varchar(20) not null,
  product_name text not null,
  price integer not null default 0,
  buyer_name text not null default '',
  buyer_contact text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, order_key)
);

drop trigger if exists trg_closing_orders_updated on public.closing_orders;
create trigger trg_closing_orders_updated
  before update on public.closing_orders
  for each row execute function public.handle_updated_at();

create index if not exists idx_closing_orders_user_sold
  on public.closing_orders(user_id, sold_at desc);

alter table public.closing_orders enable row level security;

drop policy if exists "closing_orders_owner_all" on public.closing_orders;
create policy "closing_orders_owner_all" on public.closing_orders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
