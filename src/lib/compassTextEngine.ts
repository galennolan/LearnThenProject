import type { KnowledgeTopicWithTerms } from '../types/compass';

export const COMPASS_ALGORITHM_VERSION = 'tfidf-cosine-v1';

/** Istilah teknis yang TIDAK BOLEH dihilangkan oleh stopword maupun pembersihan teks. */
export const PROTECTED_TECHNICAL_TERMS = new Set<string>([
  'ai',
  'ml',
  'dl',
  'nlp',
  'llm',
  'slm',
  'vlm',
  'rag',
  'pca',
  'k-means',
  'kmeans',
  'cnn',
  'rnn',
  'lstm',
  'gru',
  'transformer',
  'bert',
  'roberta',
  'lora',
  'qlora',
  'peft',
  'jepa',
  'vl-jepa',
  'vit',
  'nerf',
  'yolo',
  'lidar',
  'gan',
  'vae',
  'mcp',
  'api',
  'bm25',
  'tf-idf',
  'tfidf',
  'svm',
  'sgd',
  'adam',
  'relu',
  'gpu',
  'kv',
  'cot',
  'react',
  'dvc',
  'onnx',
  'vllm',
  'gguf',
  'int4',
  'umap',
  't-sne',
  'ner',
  'agi',
]);

const STOPWORDS = new Set<string>([
  // Bahasa Indonesia umum
  'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'dengan', 'pada',
  'adalah', 'atau', 'juga', 'dalam', 'akan', 'ada', 'tidak', 'ga', 'gak', 'nggak',
  'bisa', 'dapat', 'sudah', 'telah', 'belum', 'saat', 'ketika', 'karena', 'sebagai',
  'oleh', 'agar', 'supaya', 'kalau', 'klo', 'jika', 'bila', 'kalopun', 'tapi',
  'tetapi', 'namun', 'serta', 'atau', 'maupun', 'seperti', 'kayak', 'sebuah',
  'suatu', 'para', 'semua', 'semuanya', 'lebih', 'paling', 'sangat', 'banget',
  'bikin', 'buat', 'pakai', 'pake', 'menggunakan', 'digunakan', 'memiliki', 'punya',
  'jadi', 'menjadi', 'hanya', 'cuma', 'aja', 'saja', 'lagi', 'masih', 'lalu',
  'kemudian', 'nah', 'nih', 'ya', 'yah', 'sih', 'kok', 'dong', 'deh', 'kan',
  'saya', 'aku', 'kami', 'kita', 'kamu', 'anda', 'mereka', 'dia', 'nya',
  'apa', 'siapa', 'mana', 'gimana', 'bagaimana', 'kenapa', 'mengapa', 'kapan',
  'hal', 'cara', 'bagian', 'contoh', 'tentang', 'soal', 'antara', 'dari', 'lebih',
  'maap', 'maaf', 'banyak', 'byk', 'yg', 'dg', 'dgn', 'jg', 'jga', 'utk', 'dr', 'tp',
  // Bahasa Inggris umum
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'can',
  'could', 'this', 'that', 'these', 'those', 'it', 'its', 'as', 'not', 'no',
  'into', 'over', 'after', 'before', 'about', 'than', 'then', 'so', 'if',
]);

const PHRASE_CANONICAL_MAP: Array<[RegExp, string]> = [
  [/\bk[\s-]?means\b/g, 'k-means'],
  [/\btf[\s-]?idf\b/g, 'tf-idf'],
  [/\bt[\s-]?sne\b/g, 't-sne'],
  [/\bfine[\s-]?tun(?:e|ing)\b/g, 'fine-tune'],
  [/\bself[\s-]?attention\b/g, 'self-attention'],
  [/\bcross[\s-]?encoder\b/g, 'cross-encoder'],
  [/\bevol[\s-]?instruct\b/g, 'evol-instruct'],
  [/\bvl[\s-]?jepa\b/g, 'vl-jepa'],
  [/\bv[\s-]?jepa\b/g, 'vl-jepa'],
  [/\bblock[\s-]?nerf\b/g, 'block-nerf'],
  [/\bdata[\s-]?sintetis\b/g, 'data-sintetis'],
  [/\bsynthetic[\s-]?data\b/g, 'synthetic-data'],
  [/\bkv[\s-]?cache\b/g, 'kv-cache'],
  [/\bgradient[\s-]?descent\b/g, 'gradient-descent'],
  [/\bchain[\s-]?rule\b/g, 'chain-rule'],
  [/\bdot[\s-]?product\b/g, 'dot-product'],
  [/\bearly[\s-]?stopping\b/g, 'early-stopping'],
  [/\bcross[\s-]?validation\b/g, 'cross-validation'],
  [/\bsmall[\s-]?language[\s-]?model\b/g, 'small-language-model'],
  [/\blow[\s-]?resource[\s-]?language\b/g, 'low-resource-language'],
  [/\bvision[\s-]?language\b/g, 'vision-language'],
];

export interface PreprocessedCaption {
  cleanedText: string;
  hashtags: string[];
  tokens: string[];
  ngrams: string[];
}

/** Hash deterministik cepat (FNV-1a 64-bit hex) untuk mendeteksi perubahan caption. */
export function computeCaptionHash(description: string): string {
  const normalized = (description || '').replace(/\r\n/g, '\n').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}

/** 1 & 2. Ekstraksi hashtag (#tag) dan pembersihan caption. */
export function extractHashtagsFromCaption(caption: string): string[] {
  const matches = (caption || '').match(/#[A-Za-z0-9_]+/g) ?? [];
  const seen = new Set<string>();
  for (const tag of matches) {
    seen.add(tag.slice(1).toLowerCase());
  }
  return Array.from(seen);
}

/** 3. Normalisasi teks dengan mempertahankan istilah teknis penting. */
export function normalizeCompassText(rawText: string): string {
  let text = (rawText || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/@[a-z0-9_.]+/g, ' ')
    .replace(/#([a-z0-9_]+)/g, ' $1 ')
    .replace(/_/g, ' ');

  for (const [pattern, replacement] of PHRASE_CANONICAL_MAP) {
    text = text.replace(pattern, ` ${replacement} `);
  }

  // Sisakan huruf, angka, dan tanda hubung di dalam istilah teknis
  text = text.replace(/[^a-z0-9\-\s]/g, ' ');
  text = text.replace(/\s-\s|\s-$|^-\s/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

/** 4 & 5. Tokenisasi & Stopword handling (melindungi PROTECTED_TECHNICAL_TERMS). */
export function tokenizeCompassText(normalizedText: string): string[] {
  if (!normalizedText) return [];
  const rawTokens = normalizedText.split(/\s+/);
  const tokens: string[] = [];

  for (const tok of rawTokens) {
    const clean = tok.replace(/^-+|-+$/g, '');
    if (!clean) continue;

    if (PROTECTED_TECHNICAL_TERMS.has(clean)) {
      tokens.push(clean);
      continue;
    }

    if (clean.length < 2) continue;
    if (STOPWORDS.has(clean)) continue;
    tokens.push(clean);
  }

  return tokens;
}

/** Menghasilkan gabungan unigram + bigram untuk konteks frasa. */
export function buildNgrams(tokens: string[]): string[] {
  if (tokens.length === 0) return [];
  const out = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    out.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return out;
}

/** Pipeline lengkap preprocessing caption. */
export function preprocessCaption(caption: string): PreprocessedCaption {
  const hashtags = extractHashtagsFromCaption(caption);
  const cleanedText = normalizeCompassText(caption);
  const tokens = tokenizeCompassText(cleanedText);
  const ngrams = buildNgrams(tokens);
  return { cleanedText, hashtags, tokens, ngrams };
}

/** Membangun dokumen teks representasi sebuah topik kurikulum (weighted terms). */
export function buildTopicDocumentTerms(topic: KnowledgeTopicWithTerms): string[] {
  const parts: string[] = [];
  // Nama topik & keywords diberi bobot pengulangan moderat agar representatif
  parts.push(topic.name, topic.name);
  parts.push(topic.description);
  parts.push(topic.learning_outcome);
  for (const kw of topic.keywords) {
    parts.push(kw, kw);
  }
  for (const syn of topic.synonyms) {
    parts.push(syn);
  }
  const normalized = normalizeCompassText(parts.join(' '));
  const tokens = tokenizeCompassText(normalized);
  return buildNgrams(tokens);
}

export interface SharedTfIdfCorpus {
  docCount: number;
  idfMap: Map<string, number>;
}

/**
 * 6. Membangun corpus bersama untuk perhitungan IDF yang konsisten.
 * JANGAN menghitung IDF terpisah per caption.
 */
export function buildSharedTfIdfCorpus(documentsTerms: string[][]): SharedTfIdfCorpus {
  const docCount = documentsTerms.length;
  const dfMap = new Map<string, number>();

  for (const terms of documentsTerms) {
    const unique = new Set(terms);
    for (const term of unique) {
      dfMap.set(term, (dfMap.get(term) ?? 0) + 1);
    }
  }

  const idfMap = new Map<string, number>();
  for (const [term, df] of dfMap.entries()) {
    // Smoothed IDF (selalu >= 1)
    const idf = Math.log((1 + docCount) / (1 + df)) + 1;
    idfMap.set(term, idf);
  }

  return { docCount, idfMap };
}

/** Menghitung vektor TF-IDF ternormalisasi L2 dari daftar term menggunakan corpus bersama. */
export function computeTfIdfVector(
  terms: string[],
  corpus: SharedTfIdfCorpus
): Map<string, number> {
  const tfMap = new Map<string, number>();
  for (const term of terms) {
    tfMap.set(term, (tfMap.get(term) ?? 0) + 1);
  }

  const vec = new Map<string, number>();
  let normSq = 0;

  for (const [term, tf] of tfMap.entries()) {
    const idf = corpus.idfMap.get(term) ?? 1;
    const sublinearTf = 1 + Math.log(tf);
    const weight = sublinearTf * idf;
    vec.set(term, weight);
    normSq += weight * weight;
  }

  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (const [term, val] of vec.entries()) {
      vec.set(term, val / norm);
    }
  }

  return vec;
}

/** 7. Cosine Similarity antara dua vektor L2-normalized. */
export function computeCosineSimilarity(
  vecA: Map<string, number>,
  vecB: Map<string, number>
): number {
  if (vecA.size === 0 || vecB.size === 0) return 0;
  const [smaller, larger] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];
  let dot = 0;
  for (const [term, valA] of smaller.entries()) {
    const valB = larger.get(term);
    if (valB !== undefined) {
      dot += valA * valB;
    }
  }
  return Math.min(1, Math.max(0, dot));
}

interface CompiledTopicMatcher {
  topic: KnowledgeTopicWithTerms;
  vec: Map<string, number>;
  terms: Array<{ label: string; weight: number; regex: RegExp; normKey: string }>;
}

function compileTopicTerms(topic: KnowledgeTopicWithTerms) {
  const rawList = [
    ...topic.keywords.map((t) => ({ label: t, weight: 1.0 })),
    ...topic.synonyms.map((t) => ({ label: t, weight: 0.85 })),
  ];
  const seen = new Set<string>();
  const compiled: CompiledTopicMatcher['terms'] = [];

  for (const entry of rawList) {
    const normTerm = normalizeCompassText(entry.label);
    if (!normTerm || seen.has(normTerm)) continue;
    seen.add(normTerm);
    const escaped = normTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    compiled.push({
      label: entry.label,
      weight: entry.weight,
      normKey: normTerm,
      regex: new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`),
    });
  }
  return compiled;
}

function matchCompiledTopicKeywords(
  haystack: string,
  compiledTerms: CompiledTopicMatcher['terms']
): { keywordScore: number; matchedTerms: string[] } {
  const matched: string[] = [];
  let scoreSum = 0;

  for (const entry of compiledTerms) {
    if (entry.regex.test(haystack)) {
      matched.push(entry.label);
      scoreSum += entry.weight;
    }
  }

  const keywordScore = matched.length === 0 ? 0 : Math.min(1, 1 - Math.exp(-0.45 * scoreSum));
  return { keywordScore, matchedTerms: matched };
}

/** 8. Keyword & Synonym matching eksplisit pada teks ter-normalisasi + hashtag. */
export function matchTopicKeywords(
  normalizedCaption: string,
  hashtags: string[],
  topic: KnowledgeTopicWithTerms
): { keywordScore: number; matchedTerms: string[] } {
  const hay = ` ${normalizedCaption} ${hashtags.join(' ')} `;
  return matchCompiledTopicKeywords(hay, compileTopicTerms(topic));
}

export interface TopicMatchCandidate {
  topic: KnowledgeTopicWithTerms;
  cosineScore: number;
  keywordScore: number;
  similarityScore: number;
  matchedTerms: string[];
}

export interface PostAnalysisResult {
  postId: string;
  captionHash: string;
  preprocessed: PreprocessedCaption;
  matches: TopicMatchCandidate[];
}

/**
 * Menganalisis batch postingan terhadap seluruh leaf topics menggunakan CORPUS BERSAMA.
 * Mengembalikan kandidat topik di atas `minScore` (multi-label: satu post boleh > 1 topik).
 */
export function analyzePostsWithSharedCorpus(
  posts: Array<{ post_id: string; description: string }>,
  topics: KnowledgeTopicWithTerms[],
  options?: { minScore?: number; maxTopicsPerPost?: number }
): PostAnalysisResult[] {
  const minScore = options?.minScore ?? 0.18;
  const maxTopicsPerPost = options?.maxTopicsPerPost ?? 4;
  const leafTopics = topics.filter((t) => t.is_leaf && t.is_active);

  if (leafTopics.length === 0 || posts.length === 0) return [];

  const topicDocs = leafTopics.map((t) => ({
    topic: t,
    terms: buildTopicDocumentTerms(t),
  }));

  const postDocs = posts.map((p) => ({
    post_id: p.post_id,
    captionHash: computeCaptionHash(p.description),
    preprocessed: preprocessCaption(p.description),
  }));

  // Bangun corpus bersama dari seluruh topik + seluruh postingan
  const sharedCorpus = buildSharedTfIdfCorpus([
    ...topicDocs.map((d) => d.terms),
    ...postDocs.map((d) => d.preprocessed.ngrams),
  ]);

  const compiledTopics: CompiledTopicMatcher[] = topicDocs.map((d) => ({
    topic: d.topic,
    vec: computeTfIdfVector(d.terms, sharedCorpus),
    terms: compileTopicTerms(d.topic),
  }));

  return postDocs.map((pDoc) => {
    const postVec = computeTfIdfVector(pDoc.preprocessed.ngrams, sharedCorpus);
    const hay = ` ${pDoc.preprocessed.cleanedText} ${pDoc.preprocessed.hashtags.join(' ')} `;
    const candidates: TopicMatchCandidate[] = [];

    for (const tCompiled of compiledTopics) {
      const cosineScore = computeCosineSimilarity(postVec, tCompiled.vec);
      const { keywordScore, matchedTerms } = matchCompiledTopicKeywords(hay, tCompiled.terms);

      // Kombinasi berbobot TF-IDF Cosine (55%) + Exact Keyword/Synonym Matching (45%)
      const similarityScore = Number((0.55 * cosineScore + 0.45 * keywordScore).toFixed(4));

      if (similarityScore >= minScore) {
        candidates.push({
          topic: tCompiled.topic,
          cosineScore: Number(cosineScore.toFixed(4)),
          keywordScore: Number(keywordScore.toFixed(4)),
          similarityScore,
          matchedTerms,
        });
      }
    }

    candidates.sort((a, b) => b.similarityScore - a.similarityScore);

    return {
      postId: pDoc.post_id,
      captionHash: pDoc.captionHash,
      preprocessed: pDoc.preprocessed,
      matches: candidates.slice(0, maxTopicsPerPost),
    };
  });
}
