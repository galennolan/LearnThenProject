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

/** Mencocokkan naskah dengan data postingan Laporan IG berdasarkan post_id, permalink, atau shortcode. */
export function findMatchingIgPost(
  script: Pick<ContentScript, 'ig_post_id' | 'ig_permalink'>,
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
      const byCode = igPosts.find((p) => p.shortcode.toLowerCase() === code.toLowerCase());
      if (byCode) return byCode;
    }
  }

  return null;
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
    tiktok_url: input.tiktok_url?.trim() || null,
    tiktok_views: Math.max(0, Number(input.tiktok_views) || 0),
    ig_permalink: input.ig_permalink?.trim() || null,
    ig_post_id: input.ig_post_id?.trim() || null,
    notes: input.notes?.trim() || null,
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
          tiktok_url: item.tiktok_url,
          tiktok_views: item.tiktok_views,
          ig_permalink: item.ig_permalink,
          ig_post_id: item.ig_post_id,
          notes: item.notes,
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
    tiktok_url: input.tiktok_url?.trim() || null,
    tiktok_views: Math.max(0, Number(input.tiktok_views) || 0),
    ig_permalink: input.ig_permalink?.trim() || null,
    ig_post_id: input.ig_post_id?.trim() || null,
    notes: input.notes?.trim() || null,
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
          tiktok_url: updated.tiktok_url,
          tiktok_views: updated.tiktok_views,
          ig_permalink: updated.ig_permalink,
          ig_post_id: updated.ig_post_id,
          notes: updated.notes,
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
