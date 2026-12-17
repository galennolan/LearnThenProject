import { supabase } from '../lib/supabaseClient';
import { extractShortcode, normalizePermalink } from '../lib/igCsvParser';
import type { IgPostItem } from '../types/lapIg';
import type { ContentScript, ContentScriptInput } from '../types/scripts';

const LOCAL_KEY = 'outputlab_content_scripts_v1';

function readLocal(): ContentScript[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as ContentScript[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(items: ContentScript[]) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage error */
  }
}

function isTableMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = (error as { message?: string; code?: string }).message?.toLowerCase() ?? '';
  const code = (error as { code?: string }).code ?? '';
  return code === '42P01' || msg.includes('relation') || msg.includes('does not exist');
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mencocokkan naskah dengan postingan Laporan IG:
 * 1. Dari `ig_post_id`
 * 2. Dari `ig_permalink` (cocokkan URL normal atau shortcode IG)
 * 3. Fallback kemiripan judul jika link belum diisi
 */
export function findMatchingIgPost(
  script: Pick<ContentScript, 'ig_post_id' | 'ig_permalink' | 'title'>,
  igPosts: IgPostItem[]
): IgPostItem | null {
  if (script.ig_post_id) {
    const byId = igPosts.find((p) => p.post_id === script.ig_post_id);
    if (byId) return byId;
  }

  if (script.ig_permalink) {
    const norm = normalizePermalink(script.ig_permalink);
    const byLink = igPosts.find((p) => p.permalink && normalizePermalink(p.permalink) === norm);
    if (byLink) return byLink;

    const code = extractShortcode(script.ig_permalink);
    if (code) {
      const byCode = igPosts.find(
        (p) => (p.shortcode || '').toLowerCase() === code.toLowerCase()
      );
      if (byCode) return byCode;
    }
  }

  const normTitle = normalizeText(script.title || '');
  if (normTitle.length < 6) return null;

  for (const post of igPosts) {
    const normPost = normalizeText(post.title || '');
    if (normPost.length < 6) continue;
    if (normPost.includes(normTitle) || normTitle.includes(normPost)) {
      return post;
    }
  }

  const titleWords = normTitle.split(' ').filter((w) => w.length >= 3);
  if (titleWords.length < 2) return null;

  let bestPost: IgPostItem | null = null;
  let bestScore = 0;

  for (const post of igPosts) {
    const normPost = normalizeText(post.title || '');
    if (!normPost) continue;
    const postWords = new Set(normPost.split(' ').filter((w) => w.length >= 3));
    const matches = titleWords.filter((w) => postWords.has(w)).length;
    const score = matches / titleWords.length;
    if (score >= 0.6 && score > bestScore) {
      bestScore = score;
      bestPost = post;
    }
  }

  return bestPost;
}

export async function listContentScripts(): Promise<ContentScript[]> {
  const local = readLocal();

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return local;

    const { data, error } = await supabase
      .from('content_scripts')
      .select('*')
      .order('shoot_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const remote = data as ContentScript[];
      writeLocal(remote);
      return remote;
    }

    if (error && !isTableMissingError(error)) {
      console.warn('Error fetching content_scripts:', error.message);
    }
  } catch {
    /* fallback to local */
  }

  return local;
}

export async function createContentScript(
  input: ContentScriptInput
): Promise<ContentScript> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const now = new Date().toISOString();

  const item: ContentScript = {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `script-${Date.now()}`,
    user_id: userId,
    title: input.title.trim(),
    target_account: input.target_account?.trim() || null,
    hook: input.hook?.trim() || null,
    script_body: input.script_body.trim(),
    cta: input.cta?.trim() || null,
    shoot_date: input.shoot_date || null,
    status: input.status,
    ig_permalink: input.ig_permalink?.trim() || null,
    ig_post_id: input.ig_post_id?.trim() || null,
    created_at: now,
    updated_at: now,
  };

  const local = readLocal();
  writeLocal([item, ...local]);

  try {
    if (userId !== 'local') {
      const { data, error } = await supabase
        .from('content_scripts')
        .insert({
          id: item.id,
          user_id: userId,
          title: item.title,
          target_account: item.target_account,
          hook: item.hook,
          script_body: item.script_body,
          cta: item.cta,
          shoot_date: item.shoot_date,
          status: item.status,
          ig_permalink: item.ig_permalink,
          ig_post_id: item.ig_post_id,
        })
        .select()
        .single();

      if (!error && data) {
        const saved = data as ContentScript;
        writeLocal([saved, ...local]);
        return saved;
      }
    }
  } catch {
    /* local cache already updated */
  }

  return item;
}

export async function updateContentScript(
  id: string,
  input: ContentScriptInput
): Promise<ContentScript> {
  const now = new Date().toISOString();
  const local = readLocal();
  const existing = local.find((s) => s.id === id);

  const updated: ContentScript = {
    id,
    user_id: existing?.user_id || 'local',
    title: input.title.trim(),
    target_account: input.target_account?.trim() || null,
    hook: input.hook?.trim() || null,
    script_body: input.script_body.trim(),
    cta: input.cta?.trim() || null,
    shoot_date: input.shoot_date || null,
    status: input.status,
    ig_permalink: input.ig_permalink?.trim() || null,
    ig_post_id: input.ig_post_id?.trim() || null,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  writeLocal(local.map((s) => (s.id === id ? updated : s)));

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      const { data, error } = await supabase
        .from('content_scripts')
        .update({
          title: updated.title,
          target_account: updated.target_account,
          hook: updated.hook,
          script_body: updated.script_body,
          cta: updated.cta,
          shoot_date: updated.shoot_date,
          status: updated.status,
          ig_permalink: updated.ig_permalink,
          ig_post_id: updated.ig_post_id,
        })
        .eq('id', id)
        .select()
        .single();

      if (!error && data) {
        const saved = data as ContentScript;
        writeLocal(local.map((s) => (s.id === id ? saved : s)));
        return saved;
      }
    }
  } catch {
    /* ignore */
  }

  return updated;
}

export async function deleteContentScript(id: string): Promise<void> {
  const local = readLocal();
  writeLocal(local.filter((s) => s.id !== id));

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase.from('content_scripts').delete().eq('id', id);
    }
  } catch {
    /* ignore */
  }
}
