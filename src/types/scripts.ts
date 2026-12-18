export type ScriptStatus = 'draft' | 'ready_shoot' | 'shot' | 'published';

export const SCRIPT_STATUS_LABELS: Record<ScriptStatus, string> = {
  draft: 'Draf',
  ready_shoot: 'Siap Shooting',
  shot: 'Sudah Shooting',
  published: 'Sudah Tayang',
};

export interface ContentScript {
  id: string;
  user_id: string;
  title: string;
  target_account: string | null;
  hook: string | null;
  script_body: string;
  visual_reference: string | null;
  cta: string | null;
  shoot_date: string | null;
  status: ScriptStatus;
  ig_permalink: string | null;
  ig_post_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContentScriptInput {
  title: string;
  target_account?: string | null;
  hook?: string | null;
  script_body: string;
  visual_reference?: string | null;
  cta?: string | null;
  shoot_date?: string | null;
  status: ScriptStatus;
  ig_permalink?: string | null;
  ig_post_id?: string | null;
}
