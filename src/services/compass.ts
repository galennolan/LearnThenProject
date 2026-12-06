import { supabase } from '../lib/supabaseClient';
import { CURRICULUM_SEED, buildDefaultCurriculumTopics } from '../lib/compassCurriculumSeed';
import {
  COMPASS_ALGORITHM_VERSION,
  analyzePostsWithSharedCorpus,
  computeCaptionHash,
} from '../lib/compassTextEngine';
import type { IgPostItem } from '../types/lapIg';
import type {
  CoverageAnalysisRun,
  KnowledgeTopicWithTerms,
  PostTopicMatch,
} from '../types/compass';

const TOPICS_KEY = 'outputlab_compass_topics_v1';
const MATCHES_KEY = 'outputlab_compass_matches_v1';
const RUNS_KEY = 'outputlab_compass_runs_v1';
export const AUTO_CONFIRM_THRESHOLD = 0.4;

function readLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, items: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* ignore storage error */
  }
}

function isProtectedMatch(m: PostTopicMatch): boolean {
  return (
    m.mapping_source === 'manual' ||
    m.validation_status === 'confirmed' ||
    m.validation_status === 'rejected'
  );
}

/**
 * Menggabungkan hasil pemetaan otomatis baru dengan match yang sudah ada.
 * ATURAN KRITIS: Keputusan manual (manual / confirmed / rejected) TIDAK BOLEH ditimpa.
 */
export function mergeAutoMatchesPreservingManual(
  existingMatches: PostTopicMatch[],
  posts: Array<{ post_id: string; description: string }>,
  topics: KnowledgeTopicWithTerms[],
  runId: string,
  options?: { minScore?: number; maxTopicsPerPost?: number; nowIso?: string }
): PostTopicMatch[] {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const analyzedPostIds = new Set(posts.map((p) => p.post_id));

  // 1. Pertahankan seluruh match dari post yang tidak ikut dianalisis,
  //    PLUS seluruh match yang dilindungi (manual / confirmed / rejected) pada post yang dianalisis.
  const keptMatches: PostTopicMatch[] = [];
  const protectedKeys = new Set<string>();

  for (const m of existingMatches) {
    if (!analyzedPostIds.has(m.post_id) || isProtectedMatch(m)) {
      keptMatches.push(m);
      protectedKeys.add(`${m.post_id}::${m.topic_id}`);
    }
  }

  // 2. Jalankan engine TF-IDF + Cosine Similarity dengan corpus bersama
  const analysisResults = analyzePostsWithSharedCorpus(posts, topics, {
    minScore: options?.minScore ?? 0.18,
    maxTopicsPerPost: options?.maxTopicsPerPost ?? 4,
  });

  // 3. Tambahkan hasil auto-mapping hanya jika pasangan (post_id, topic_id) belum dilindungi
  const autoMatches: PostTopicMatch[] = [];
  for (const res of analysisResults) {
    for (const cand of res.matches) {
      const key = `${res.postId}::${cand.topic.id}`;
      if (protectedKeys.has(key)) continue;

      autoMatches.push({
        post_id: res.postId,
        topic_id: cand.topic.id,
        run_id: runId,
        similarity_score: cand.similarityScore,
        matched_terms: cand.matchedTerms,
        caption_hash: res.captionHash,
        algorithm_version: COMPASS_ALGORITHM_VERSION,
        mapping_source: 'auto',
        validation_status:
          cand.similarityScore > AUTO_CONFIRM_THRESHOLD ? 'confirmed' : 'pending',
        analyzed_at: nowIso,
      });
    }
  }

  return [...keptMatches, ...autoMatches];
}

/** Tindakan Manual 1: Confirm match. */
export function applyConfirmMatch(
  matches: PostTopicMatch[],
  postId: string,
  topicId: string
): PostTopicMatch[] {
  const nowIso = new Date().toISOString();
  return matches.map((m) =>
    m.post_id === postId && m.topic_id === topicId
      ? { ...m, validation_status: 'confirmed', analyzed_at: nowIso }
      : m
  );
}

/** Tindakan Manual 2: Reject match (tetap tersimpan sebagai rejected agar auto-run tidak mengulanginya). */
export function applyRejectMatch(
  matches: PostTopicMatch[],
  postId: string,
  topicId: string
): PostTopicMatch[] {
  const nowIso = new Date().toISOString();
  return matches.map((m) =>
    m.post_id === postId && m.topic_id === topicId
      ? { ...m, validation_status: 'rejected', analyzed_at: nowIso }
      : m
  );
}

/** Tindakan Manual 3: Add another topic secara manual (langsung confirmed). */
export function applyAddManualTopicMatch(
  matches: PostTopicMatch[],
  post: { post_id: string; description: string },
  topicId: string
): PostTopicMatch[] {
  const nowIso = new Date().toISOString();
  const captionHash = computeCaptionHash(post.description);
  const idx = matches.findIndex((m) => m.post_id === post.post_id && m.topic_id === topicId);

  if (idx !== -1) {
    return matches.map((m, i) =>
      i === idx
        ? {
            ...m,
            mapping_source: 'manual',
            validation_status: 'confirmed',
            caption_hash: captionHash,
            analyzed_at: nowIso,
          }
        : m
    );
  }

  const manualMatch: PostTopicMatch = {
    post_id: post.post_id,
    topic_id: topicId,
    run_id: null,
    similarity_score: 1,
    matched_terms: ['manual'],
    caption_hash: captionHash,
    algorithm_version: COMPASS_ALGORITHM_VERSION,
    mapping_source: 'manual',
    validation_status: 'confirmed',
    analyzed_at: nowIso,
  };

  return [...matches, manualMatch];
}

/** Tindakan Manual 4: Change topic (reject topik lama, tambahkan/confirm topik baru secara manual). */
export function applyChangeMatchTopic(
  matches: PostTopicMatch[],
  post: { post_id: string; description: string },
  oldTopicId: string,
  newTopicId: string
): PostTopicMatch[] {
  if (oldTopicId === newTopicId) {
    return applyConfirmMatch(matches, post.post_id, oldTopicId);
  }
  const afterReject = applyRejectMatch(matches, post.post_id, oldTopicId);
  return applyAddManualTopicMatch(afterReject, post, newTopicId);
}

// ======================== SUPABASE + LOCAL PERSISTENCE ========================

export async function ensureCurriculumTopics(): Promise<KnowledgeTopicWithTerms[]> {
  const local = readLocal<KnowledgeTopicWithTerms>(TOPICS_KEY);
  const seedTopics = buildDefaultCurriculumTopics();

  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth?.user?.id;
    if (!userId) {
      if (local.length > 0) return local;
      writeLocal(TOPICS_KEY, seedTopics);
      return seedTopics;
    }

    const { data: existingRows, error } = await supabase
      .from('knowledge_topics')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) {
      if (local.length > 0) return local;
      writeLocal(TOPICS_KEY, seedTopics);
      return seedTopics;
    }

    if (!existingRows || existingRows.length === 0) {
      // Seed parent domains first, then leaf subtopics
      const slugToUuid = new Map<string, string>();
      const parents = CURRICULUM_SEED.filter((n) => !n.parent_slug);
      const leaves = CURRICULUM_SEED.filter((n) => Boolean(n.parent_slug));

      for (const p of parents) {
        const { data: inserted } = await supabase
          .from('knowledge_topics')
          .insert({
            user_id: userId,
            slug: p.slug,
            name: p.name,
            parent_topic_id: null,
            is_leaf: false,
            description: p.description,
            learning_outcome: p.learning_outcome,
            target_weight: p.target_weight,
            is_active: p.is_active,
            sort_order: p.sort_order,
          })
          .select('id, slug')
          .single();
        if (inserted) slugToUuid.set(inserted.slug, inserted.id);
      }

      for (const leaf of leaves) {
        const parentId = leaf.parent_slug ? slugToUuid.get(leaf.parent_slug) ?? null : null;
        const { data: inserted } = await supabase
          .from('knowledge_topics')
          .insert({
            user_id: userId,
            slug: leaf.slug,
            name: leaf.name,
            parent_topic_id: parentId,
            is_leaf: true,
            description: leaf.description,
            learning_outcome: leaf.learning_outcome,
            target_weight: leaf.target_weight,
            is_active: leaf.is_active,
            sort_order: leaf.sort_order,
          })
          .select('id, slug')
          .single();

        if (inserted) {
          slugToUuid.set(inserted.slug, inserted.id);
          const kwRows = [
            ...leaf.keywords.map((term) => ({
              user_id: userId,
              topic_id: inserted.id,
              term,
              term_type: 'keyword' as const,
              weight: 1.0,
            })),
            ...leaf.synonyms.map((term) => ({
              user_id: userId,
              topic_id: inserted.id,
              term,
              term_type: 'synonym' as const,
              weight: 0.85,
            })),
          ];
          if (kwRows.length > 0) {
            await supabase.from('knowledge_keywords').insert(kwRows);
          }
          await supabase.from('knowledge_topic_targets').insert({
            user_id: userId,
            topic_id: inserted.id,
            target_posts: 1,
            min_similarity_threshold: 0.18,
            is_required: true,
          });
        }
      }
    }

    // Read hydrated topics + keywords + targets
    const [{ data: topicRows }, { data: kwRows }, { data: targetRows }] = await Promise.all([
      supabase.from('knowledge_topics').select('*').order('sort_order', { ascending: true }),
      supabase.from('knowledge_keywords').select('*'),
      supabase.from('knowledge_topic_targets').select('*'),
    ]);

    if (Array.isArray(topicRows) && topicRows.length > 0) {
      const kwMap = new Map<string, { keywords: string[]; synonyms: string[] }>();
      for (const kw of kwRows ?? []) {
        const cur = kwMap.get(kw.topic_id) ?? { keywords: [], synonyms: [] };
        if (kw.term_type === 'synonym') cur.synonyms.push(kw.term);
        else cur.keywords.push(kw.term);
        kwMap.set(kw.topic_id, cur);
      }

      const targetMap = new Map<string, { target_posts: number; min_similarity_threshold: number }>();
      for (const tr of targetRows ?? []) {
        targetMap.set(tr.topic_id, {
          target_posts: Number(tr.target_posts) || 1,
          min_similarity_threshold: Number(tr.min_similarity_threshold) || 0.18,
        });
      }

      const idToSlug = new Map<string, string>(topicRows.map((r) => [r.id, r.slug]));

      const hydrated: KnowledgeTopicWithTerms[] = topicRows.map((r) => {
        const terms = kwMap.get(r.id) ?? { keywords: [], synonyms: [] };
        const target = targetMap.get(r.id) ?? {
          target_posts: 1,
          min_similarity_threshold: 0.18,
        };
        return {
          id: r.id,
          user_id: r.user_id,
          slug: r.slug,
          name: r.name,
          parent_topic_id: r.parent_topic_id,
          parent_slug: r.parent_topic_id ? idToSlug.get(r.parent_topic_id) ?? null : null,
          is_leaf: Boolean(r.is_leaf),
          description: r.description ?? '',
          learning_outcome: r.learning_outcome ?? '',
          target_weight: Number(r.target_weight) || 1,
          is_active: Boolean(r.is_active),
          sort_order: Number(r.sort_order) || 0,
          keywords: terms.keywords,
          synonyms: terms.synonyms,
          target_posts: target.target_posts,
          min_similarity_threshold: target.min_similarity_threshold,
        };
      });

      writeLocal(TOPICS_KEY, hydrated);
      return hydrated;
    }
  } catch {
    /* fallback to local/seed */
  }

  if (local.length > 0) return local;
  writeLocal(TOPICS_KEY, seedTopics);
  return seedTopics;
}

export async function listPostTopicMatches(): Promise<PostTopicMatch[]> {
  const local = readLocal<PostTopicMatch>(MATCHES_KEY);
  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return local;

    const { data, error } = await supabase
      .from('instagram_post_topic_matches')
      .select('*')
      .order('similarity_score', { ascending: false });

    if (!error && Array.isArray(data) && data.length > 0) {
      const mapped: PostTopicMatch[] = data.map((r) => ({
        id: r.id,
        user_id: r.user_id,
        post_id: r.post_id,
        topic_id: r.topic_id,
        run_id: r.run_id,
        similarity_score: Number(r.similarity_score) || 0,
        matched_terms: Array.isArray(r.matched_terms) ? r.matched_terms : [],
        caption_hash: r.caption_hash,
        algorithm_version: r.algorithm_version,
        mapping_source: r.mapping_source,
        validation_status: r.validation_status,
        analyzed_at: r.analyzed_at,
      }));
      writeLocal(MATCHES_KEY, mapped);
      return mapped;
    }
  } catch {
    /* fallback to local */
  }
  return local;
}

export async function persistMatches(matches: PostTopicMatch[]): Promise<void> {
  writeLocal(MATCHES_KEY, matches);

  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth?.user?.id;
    if (!userId || matches.length === 0) return;

    const rows = matches.map((m) => ({
      user_id: userId,
      post_id: m.post_id,
      topic_id: m.topic_id,
      run_id: m.run_id ?? null,
      similarity_score: m.similarity_score,
      matched_terms: m.matched_terms,
      caption_hash: m.caption_hash,
      algorithm_version: m.algorithm_version,
      mapping_source: m.mapping_source,
      validation_status: m.validation_status,
      analyzed_at: m.analyzed_at,
    }));

    const { error } = await supabase
      .from('instagram_post_topic_matches')
      .upsert(rows, { onConflict: 'user_id,post_id,topic_id' });

    if (error) {
      console.warn('Upsert instagram_post_topic_matches warning:', error.message);
    }
  } catch {
    /* local cache already updated */
  }
}

export async function listCoverageRuns(): Promise<CoverageAnalysisRun[]> {
  const local = readLocal<CoverageAnalysisRun>(RUNS_KEY);
  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return local;

    const { data, error } = await supabase
      .from('coverage_analysis_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);

    if (!error && Array.isArray(data) && data.length > 0) {
      writeLocal(RUNS_KEY, data as CoverageAnalysisRun[]);
      return data as CoverageAnalysisRun[];
    }
  } catch {
    /* fallback to local */
  }
  return local;
}

export async function saveCoverageRun(run: CoverageAnalysisRun): Promise<CoverageAnalysisRun> {
  const local = readLocal<CoverageAnalysisRun>(RUNS_KEY);
  writeLocal(RUNS_KEY, [run, ...local].slice(0, 20));

  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth?.user?.id;
    if (userId) {
      const { data, error } = await supabase
        .from('coverage_analysis_runs')
        .insert({
          id: run.id,
          user_id: userId,
          algorithm_version: run.algorithm_version,
          account_filter: run.account_filter,
          date_from: run.date_from,
          date_to: run.date_to,
          total_posts_analyzed: run.total_posts_analyzed,
          total_target_topics: run.total_target_topics,
          covered_topics: run.covered_topics,
          needs_review_topics: run.needs_review_topics,
          gap_topics: run.gap_topics,
          overall_coverage_pct: run.overall_coverage_pct,
        })
        .select()
        .single();
      if (!error && data) return data as CoverageAnalysisRun;
    }
  } catch {
    /* ignore */
  }
  return run;
}

export async function ensurePostsInSupabase(posts: IgPostItem[]): Promise<void> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth?.user?.id;
    if (!userId || posts.length === 0) return;

    const rows = posts.map((p) => ({
      user_id: userId,
      post_id: p.post_id,
      account_id: p.account_id,
      username: p.username,
      account_name: p.account_name,
      description: p.description,
      duration_sec: p.duration_sec,
      published_raw: p.published_raw,
      published_at: p.published_at,
      permalink: p.permalink,
      post_type: p.post_type,
      data_comment: p.data_comment,
      date_preset: p.date_preset,
      views: p.views,
      reach: p.reach,
      likes: p.likes,
      shares: p.shares,
      follows: p.follows,
      comments: p.comments,
      saves: p.saves,
    }));

    await supabase
      .from('instagram_posts')
      .upsert(rows, { onConflict: 'user_id,post_id' });
  } catch {
    /* ignore */
  }
}
