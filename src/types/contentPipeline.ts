export type ContentSourceType = 'diary_storyworthy' | 'learning_note';

export type ContentFunnelStatus =
  | 'raw'
  | 'needs_info'
  | 'audited'
  | 'prompt_selected'
  | 'personalized'
  | 'approved'
  | 'scheduled'
  | 'published';

export type ContentFormat = 'blog_story' | 'portal_news';

export interface ContentPipelineItem {
  id: string;
  user_id: string;
  source_type: ContentSourceType;
  diary_id: string | null;
  learning_note_id: string | null;
  title: string;
  raw_snapshot: string;
  chunk_index: number;
  status: ContentFunnelStatus;
  created_at: string;
  updated_at: string;
}

export interface ContentNoteAudit {
  id: string;
  user_id: string;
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
  raw_model_response: Record<string, unknown> | null;
  audited_at: string;
  created_at: string;
}

export interface ContentPrompt {
  id: string;
  user_id: string;
  pipeline_item_id: string;
  format_type: ContentFormat;
  angle_title: string;
  prompt_text: string;
  is_selected: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContentDraft {
  id: string;
  user_id: string;
  pipeline_item_id: string;
  prompt_id: string | null;
  persona_preset: string;
  locked_facts: Record<string, unknown>;
  draft_body: string;
  is_approved: boolean;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContentPublication {
  id: string;
  user_id: string;
  draft_id: string;
  channel: string;
  scheduled_at: string | null;
  published_url: string | null;
  publish_status: 'draft' | 'scheduled' | 'published' | 'failed';
  output_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface InboxSourceRow {
  source_type: ContentSourceType;
  source_id: string;
  title: string;
  excerpt: string;
  raw_content: string;
  date: string;
  pipeline_item?: ContentPipelineItem | null;
}
