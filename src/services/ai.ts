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

function extractJson(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

export async function analyze5W1H(input: {
  sourceType: 'diary_storyworthy' | 'learning_note';
  title: string;
  content: string;
}): Promise<string> {
  const settings = getAiSettings();
  if (!settings.apiKey) {
    throw new Error('API key AI belum diisi. Isi di Pengaturan AI dulu.');
  }

  const system = `Kamu adalah editor audit konten. Analisis catatan berikut berdasarkan tipe sumbernya:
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
- Jangan menambah teks di luar JSON.`;

  const user = `source_type: ${input.sourceType}
title: ${input.title}

content:
${input.content}`;

  const res = await fetch(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`AI request gagal (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim() || '';
  if (!content) throw new Error('AI tidak mengembalikan konten.');
  return extractJson(content);
}
