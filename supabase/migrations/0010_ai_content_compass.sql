-- OutputLab 0010 — AI Content Compass
-- Skema taksonomi kurikulum, pemetaan topik TF-IDF, validasi manual, dan riwayat analisis coverage.

-- 1. knowledge_topics
create table if not exists public.knowledge_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slug varchar(120) not null,
  name varchar(160) not null,
  parent_topic_id uuid,
  is_leaf boolean not null default true,
  description text not null default '',
  learning_outcome text not null default '',
  target_weight numeric(5,2) not null default 1.00 check (target_weight >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, slug),
  constraint fk_knowledge_topics_parent
    foreign key (user_id, parent_topic_id)
    references public.knowledge_topics(user_id, id)
    on delete cascade
);

-- 2. knowledge_keywords
create table if not exists public.knowledge_keywords (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null,
  term varchar(120) not null,
  term_type varchar(20) not null default 'keyword'
    check (term_type in ('keyword', 'synonym')),
  weight numeric(4,2) not null default 1.00 check (weight > 0),
  created_at timestamptz not null default now(),
  unique (user_id, topic_id, term, term_type),
  constraint fk_knowledge_keywords_topic
    foreign key (user_id, topic_id)
    references public.knowledge_topics(user_id, id)
    on delete cascade
);

-- 3. knowledge_topic_targets
create table if not exists public.knowledge_topic_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id uuid not null,
  target_posts integer not null default 1 check (target_posts >= 1),
  min_similarity_threshold numeric(4,3) not null default 0.180
    check (min_similarity_threshold >= 0 and min_similarity_threshold <= 1),
  is_required boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, topic_id),
  constraint fk_knowledge_targets_topic
    foreign key (user_id, topic_id)
    references public.knowledge_topics(user_id, id)
    on delete cascade
);

-- 4. coverage_analysis_runs
create table if not exists public.coverage_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  algorithm_version varchar(32) not null,
  account_filter varchar(100),
  date_from date,
  date_to date,
  total_posts_analyzed integer not null default 0,
  total_target_topics integer not null default 0,
  covered_topics integer not null default 0,
  needs_review_topics integer not null default 0,
  gap_topics integer not null default 0,
  overall_coverage_pct numeric(5,2) not null default 0,
  summary_json jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

-- 5. instagram_post_topic_matches
create table if not exists public.instagram_post_topic_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id varchar(64) not null,
  topic_id uuid not null,
  run_id uuid,
  similarity_score numeric(6,4) not null default 0
    check (similarity_score >= 0 and similarity_score <= 1),
  matched_terms text[] not null default '{}',
  caption_hash varchar(64) not null,
  algorithm_version varchar(32) not null,
  mapping_source varchar(20) not null default 'auto'
    check (mapping_source in ('auto', 'manual')),
  validation_status varchar(20) not null default 'pending'
    check (validation_status in ('pending', 'confirmed', 'rejected')),
  analyzed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, post_id, topic_id),
  constraint fk_matches_post
    foreign key (user_id, post_id)
    references public.instagram_posts(user_id, post_id)
    on delete cascade,
  constraint fk_matches_topic
    foreign key (user_id, topic_id)
    references public.knowledge_topics(user_id, id)
    on delete cascade,
  constraint fk_matches_run
    foreign key (user_id, run_id)
    references public.coverage_analysis_runs(user_id, id)
    on delete set null
);

-- Triggers updated_at
drop trigger if exists trg_knowledge_topics_updated on public.knowledge_topics;
create trigger trg_knowledge_topics_updated
  before update on public.knowledge_topics
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_knowledge_topic_targets_updated on public.knowledge_topic_targets;
create trigger trg_knowledge_topic_targets_updated
  before update on public.knowledge_topic_targets
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_instagram_post_topic_matches_updated on public.instagram_post_topic_matches;
create trigger trg_instagram_post_topic_matches_updated
  before update on public.instagram_post_topic_matches
  for each row execute function public.handle_updated_at();

-- Indexes untuk query utama
create index if not exists idx_knowledge_topics_user_parent
  on public.knowledge_topics(user_id, parent_topic_id, is_active);
create index if not exists idx_knowledge_keywords_user_topic
  on public.knowledge_keywords(user_id, topic_id);
create index if not exists idx_coverage_runs_user_created
  on public.coverage_analysis_runs(user_id, created_at desc);
create index if not exists idx_post_topic_matches_user_topic
  on public.instagram_post_topic_matches(user_id, topic_id, validation_status);
create index if not exists idx_post_topic_matches_user_post
  on public.instagram_post_topic_matches(user_id, post_id);
create index if not exists idx_post_topic_matches_run
  on public.instagram_post_topic_matches(run_id);

-- Row Level Security (RLS)
alter table public.knowledge_topics enable row level security;
alter table public.knowledge_keywords enable row level security;
alter table public.knowledge_topic_targets enable row level security;
alter table public.coverage_analysis_runs enable row level security;
alter table public.instagram_post_topic_matches enable row level security;

create policy "knowledge_topics_owner_all" on public.knowledge_topics
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "knowledge_keywords_owner_all" on public.knowledge_keywords
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "knowledge_topic_targets_owner_all" on public.knowledge_topic_targets
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "coverage_analysis_runs_owner_all" on public.coverage_analysis_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "instagram_post_topic_matches_owner_all" on public.instagram_post_topic_matches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
