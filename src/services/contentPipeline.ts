import { supabase } from '../lib/supabaseClient';
import type { DiaryEntry, LearningItem, LearningNote } from '../types';
import type {
  ContentFormat,
  ContentFunnelStatus,
  ContentNoteAudit,
  ContentPipelineItem,
  ContentSourceType,
  InboxSourceRow,
} from '../types/contentPipeline';

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code ?? '';
  const msg = ((error as { message?: string }).message ?? '').toLowerCase();
  return code === '42P01' || (msg.includes('relation') && msg.includes('does not exist'));
}

function clip(text: string, max = 120): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).trimEnd() + '…';
}

export async function listPipelineItems(): Promise<ContentPipelineItem[]> {
  const { data, error } = await supabase
    .from('content_pipeline_items')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) {
    if (isMissingTable(error)) return [];
    throw new Error(error.message);
  }
  return (data ?? []) as ContentPipelineItem[];
}

export async function createPipelineItem(input: {
  source_type: ContentSourceType;
  diary_id?: string | null;
  learning_note_id?: string | null;
  title: string;
  raw_snapshot: string;
  chunk_index?: number;
}): Promise<ContentPipelineItem> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Harus login.');

  const payload = {
    user_id: userId,
    source_type: input.source_type,
    diary_id: input.source_type === 'diary_storyworthy' ? input.diary_id ?? null : null,
    learning_note_id: input.source_type === 'learning_note' ? input.learning_note_id ?? null : null,
    title: input.title.trim(),
    raw_snapshot: input.raw_snapshot.trim(),
    chunk_index: input.chunk_index ?? 0,
    status: 'raw' as ContentFunnelStatus,
  };

  const { data, error } = await supabase
    .from('content_pipeline_items')
    .insert(payload)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as ContentPipelineItem;
}

export async function updatePipelineItemStatus(id: string, status: ContentFunnelStatus): Promise<void> {
  const { error } = await supabase
    .from('content_pipeline_items')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updatePipelineSnapshot(id: string, raw_snapshot: string, title?: string): Promise<void> {
  const payload: Record<string, string> = { raw_snapshot, updated_at: new Date().toISOString() };
  if (title) payload.title = title;
  const { error } = await supabase.from('content_pipeline_items').update(payload).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function listInboxSources(): Promise<InboxSourceRow[]> {
  const [diariesRes, notesRes, itemsRes, pipelineItems] = await Promise.all([
    supabase
      .from('diaries')
      .select('id,user_id,entry_date,content,created_at,updated_at')
      .order('entry_date', { ascending: false }),
    supabase
      .from('learning_notes')
      .select('id,user_id,learning_item_id,understanding,critical_comment,questions,ideas,created_at,updated_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('learning_items')
      .select('id,title,topic,learning_goal,created_at'),
    listPipelineItems(),
  ]);

  if (diariesRes.error && !isMissingTable(diariesRes.error)) {
    throw new Error(diariesRes.error.message);
  }
  if (notesRes.error) throw new Error(notesRes.error.message);
  if (itemsRes.error) throw new Error(itemsRes.error.message);

  const diaries = (diariesRes.data ?? []) as DiaryEntry[];
  const notes = (notesRes.data ?? []) as LearningNote[];
  const items = (itemsRes.data ?? []) as Pick<LearningItem, 'id' | 'title' | 'topic' | 'learning_goal' | 'created_at'>[];
  const itemById = new Map(items.map((it) => [it.id, it]));

  const pipelineBySource = new Map<string, ContentPipelineItem>();
  for (const p of pipelineItems) {
    if (p.diary_id) pipelineBySource.set(`diary:${p.diary_id}`, p);
    if (p.learning_note_id) pipelineBySource.set(`note:${p.learning_note_id}`, p);
  }

  const diaryRows: InboxSourceRow[] = diaries.map((d) => ({
    source_type: 'diary_storyworthy',
    source_id: d.id,
    title: `Diary ${d.entry_date} - ${clip(d.content, 50) || 'Tanpa judul'}`,
    excerpt: clip(d.content, 140),
    raw_content: (d.content || '').trim(),
    date: d.entry_date || d.created_at,
    pipeline_item: pipelineBySource.get(`diary:${d.id}`) ?? null,
  }));

  const noteRows: InboxSourceRow[] = notes.map((n) => {
    const item = itemById.get(n.learning_item_id);
    const baseTitle = item?.title || 'Catatan Belajar';
    const contextParts = [
      item?.title ? `Judul materi: ${item.title}` : '',
      item?.topic ? `Topik: ${item.topic}` : '',
      item?.learning_goal ? `Tujuan belajar: ${item.learning_goal}` : '',
    ].filter(Boolean);
    const bodyParts = [
      n.understanding ? `Pemahaman:\n${n.understanding}` : '',
      n.critical_comment ? `Komentar kritis:\n${n.critical_comment}` : '',
      n.questions ? `Pertanyaan:\n${n.questions}` : '',
      n.ideas ? `Ide:\n${n.ideas}` : '',
    ].filter(Boolean);
    const raw = [...contextParts, ...bodyParts].join('\n\n').trim();
    return {
      source_type: 'learning_note',
      source_id: n.id,
      title: `${baseTitle}`,
      excerpt: clip(n.understanding || '', 140),
      raw_content: raw || n.understanding || '',
      date: n.created_at,
      pipeline_item: pipelineBySource.get(`note:${n.id}`) ?? null,
    };
  });

  // Urutkan dari yang terlama agar progres kronologis
  return [...diaryRows, ...noteRows].sort((a, b) => (a.date > b.date ? 1 : -1));
}

export async function listAudits(pipelineItemId: string): Promise<ContentNoteAudit[]> {
  const { data, error } = await supabase
    .from('content_note_audits')
    .select('*')
    .eq('pipeline_item_id', pipelineItemId)
    .order('audited_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as ContentNoteAudit[];
}

export async function createAudit(input: {
  pipeline_item_id: string;
  who: string | null;
  what: string | null;
  when_context: string | null;
  where_context: string | null;
  why_context: string | null;
  how_context: string | null;
  completeness_score: number;
  weaknesses: string[];
  recommended_formats: ContentFormat[];
  verdict: 'approved' | 'needs_info';
}): Promise<ContentNoteAudit> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Harus login.');

  const { data, error } = await supabase
    .from('content_note_audits')
    .insert({ ...input, user_id: userId })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as ContentNoteAudit;
}
