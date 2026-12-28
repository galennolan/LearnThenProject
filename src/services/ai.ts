export interface AiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
}

const STORAGE_KEY = 'outputlab_ai_settings';

export function getAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AiSettings>) : {};
    return {
      baseUrl: parsed.baseUrl || (import.meta.env.VITE_AI_BASE_URL as string) || 'https://api.openai.com/v1',
      apiKey: parsed.apiKey || (import.meta.env.VITE_AI_API_KEY as string) || '',
      model: parsed.model || (import.meta.env.VITE_AI_MODEL as string) || 'gpt-4o-mini',
    };
  } catch {
    return {
      baseUrl: (import.meta.env.VITE_AI_BASE_URL as string) || 'https://api.openai.com/v1',
      apiKey: (import.meta.env.VITE_AI_API_KEY as string) || '',
      model: (import.meta.env.VITE_AI_MODEL as string) || 'gpt-4o-mini',
    };
  }
}

export function saveAiSettings(settings: AiSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function build5W1HPrompt(input: {
  sourceType: 'diary_storyworthy' | 'learning_note';
  title: string;
  content: string;
}): string {
  return `Kamu adalah editor audit konten. Analisis catatan berikut berdasarkan tipe sumbernya:
- diary_storyworthy (sumber: diary.content, konteks tanggal ada di judul/snapshot): nilai momen perubahan, detail konkret, emosi, dan pelajaran akhir.
- learning_note (sumber: learning_notes.understanding + konteks learning_items): nilai kejelasan konsep, bukti/contoh, relevansi audiens, dan struktur.

Keluarkan HANYA JSON valid dengan schema:
{
  "who": "string|null",
  "what": "string|null",
  "when": "string|null",
  "where": "string|null",
  "why": "string|null",
  "how": "string|null",
  "completeness_score": 0,
  "weaknesses": ["..."],
  "recommended_formats": ["blog_story", "portal_news"],
  "verdict": "approved|needs_info"
}

Aturan:
- completeness_score integer 0-100.
- weaknesses array string, spesifik dan actionable.
- recommended_formats hanya boleh berisi "blog_story" dan/atau "portal_news".
- verdict "approved" hanya jika informasi inti cukup jelas; jika tidak "needs_info".
- Jangan menambah teks di luar JSON.

---
SUMBER DATA
source_type: ${input.sourceType}
title: ${input.title}

content:
${input.content}`;
}
