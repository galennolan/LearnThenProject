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

const AUTHOR_PERSPECTIVE = `Perspektif penulis (gunakan sebagai lensa, tidak saklek):
- Latar belakang: dosen Sistem Informasi / Teknik Informatika, berdomisili di Surakarta.
- Kuat di: sistem informasi, komputer/teknologi, marketing, ekonomi/bisnis, filsafat.
- Gaya: grounded, praktis, reflektif, bisa mengaitkan konsep teknis dengan dampak manusia/bisnis/masyarakat.
- Jangan memaksakan semua lensa sekaligus; pilih yang paling relevan dengan isi catatan.`;

export function build5W1HPrompt(input: {
  sourceType: 'diary_storyworthy' | 'learning_note';
  title: string;
  content: string;
}): string {
  return `Kamu adalah editor audit konten. Analisis catatan berikut berdasarkan tipe sumbernya:
- diary_storyworthy (sumber: diary.content, konteks tanggal ada di judul/snapshot): nilai momen perubahan, detail konkret, emosi, dan pelajaran akhir.
- learning_note (sumber: learning_notes.understanding + konteks learning_items): nilai kejelasan konsep, bukti/contoh, relevansi audiens, dan struktur.

${AUTHOR_PERSPECTIVE}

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
- Saat menilai/menulis why dan how, pertimbangkan relevansi ke audiens (mahasiswa/praktisi/umum) dan konteks lokal (Surakarta/Indonesia) bila relevan.
- Jangan menambah teks di luar JSON.

---
SUMBER DATA
source_type: ${input.sourceType}
title: ${input.title}

content:
${input.content}`;
}

export function buildWritingPrompt(input: {
  format: 'blog_story' | 'portal_news';
  sourceType: 'diary_storyworthy' | 'learning_note';
  title: string;
  snapshot: string;
  audit: {
    who?: string | null;
    what?: string | null;
    when?: string | null;
    where?: string | null;
    why?: string | null;
    how?: string | null;
    completeness_score?: number;
    weaknesses?: string[];
  } | null;
}): string {
  const facts = input.audit
    ? `Fakta 5W1H (hasil audit, jangan diubah/ditambah):
- Who: ${input.audit.who || '-'}
- What: ${input.audit.what || '-'}
- When: ${input.audit.when || '-'}
- Where: ${input.audit.where || '-'}
- Why: ${input.audit.why || '-'}
- How: ${input.audit.how || '-'}
- Skor kelengkapan: ${input.audit.completeness_score ?? '-'}
- Kelemahan yang harus dihindari: ${(input.audit.weaknesses || []).join('; ') || '-'}`
    : 'Fakta 5W1H: belum ada audit. Jangan mengarang fakta; tandai bagian yang butuh info.';

  if (input.format === 'blog_story') {
    return `Kamu adalah penulis blog. Tulis draf artikel blog story/reflektif dalam Bahasa Indonesia.

${AUTHOR_PERSPECTIVE}

${facts}

Sumber (${input.sourceType}): ${input.title}
Isi sumber:
${input.snapshot}

Instruksi format blog_story:
- Gunakan hook emosional yang kuat di pembuka.
- Struktur: masalah/konteks -> titik balik -> insight/pelajaran.
- Nada reflektif, manusiawi, spesifik, grounded.
- Kaitkan insight dengan lensa yang relevan (marketing/ekonomi/filsafat/sistem informasi-komputer/dunia dosen) bila natural; jangan dipaksakan.
- JANGAN mengarang fakta di luar 5W1H/sumber. Jika ada celah info, tulis "[PERLU INFO: ...]".
- Beri judul yang menarik, lalu isi artikel.`;
  }

  return `Kamu adalah jurnalis/editor portal berita. Tulis draf berita/analisis portal dalam Bahasa Indonesia.

${AUTHOR_PERSPECTIVE}

${facts}

Sumber (${input.sourceType}): ${input.title}
Isi sumber:
${input.snapshot}

Instruksi format portal_news:
- Gunakan piramida terbalik: lead 5W1H padat di paragraf pertama.
- Lanjutkan konteks, detail penting, dan dampak/relevansi publik.
- Nada informatif, jelas, objektif, tetap grounded.
- Bila relevan, beri sudut pandang dampak ke bisnis/teknologi/pendidikan/masyarakat lokal (Surakarta/Indonesia) tanpa mengarang fakta.
- JANGAN mengarang fakta di luar 5W1H/sumber. Jika ada celah info, tulis "[PERLU INFO: ...]".
- Sertakan judul berita yang tajam.`;
}
