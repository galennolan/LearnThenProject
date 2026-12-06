import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';

// Bundle TS modules in-memory using esbuild so we test the exact TypeScript source
const result = await esbuild.build({
  stdin: {
    contents: `
      export * from './src/lib/compassTextEngine.ts';
      export * from './src/lib/compassCurriculumSeed.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
});

const mod = { exports: {} };
const require = createRequire(import.meta.url);
const fn = new Function('exports', 'require', 'module', result.outputFiles[0].text);
fn(mod.exports, require, mod);

const {
  preprocessCaption,
  buildSharedTfIdfCorpus,
  computeTfIdfVector,
  computeCosineSimilarity,
  computeCaptionHash,
  analyzePostsWithSharedCorpus,
  buildDefaultCurriculumTopics,
} = mod.exports;

const topics = buildDefaultCurriculumTopics();

// 1. Technical terms must NOT be stripped
{
  const res = preprocessCaption(
    'Perbandingan PCA vs K-Means, serta LLM, RAG, CNN, RNN, dan Transformer di produksi #AI #LLM'
  );
  for (const term of ['pca', 'k-means', 'llm', 'rag', 'cnn', 'rnn', 'transformer', 'ai']) {
    assert.ok(res.tokens.includes(term), `Expected protected term "${term}" in tokens`);
  }
  assert.deepEqual(res.hashtags, ['ai', 'llm']);
}

// 2. Shared corpus IDF consistency & cosine similarity
{
  const corpus = buildSharedTfIdfCorpus([
    ['rag', 'retrieval', 'reranking'],
    ['rag', 'chunking', 'indexing'],
    ['cnn', 'yolo', 'lidar'],
  ]);
  // 'rag' appears in 2 docs, 'reranking' in 1 doc -> idf(reranking) > idf(rag)
  assert.ok(corpus.idfMap.get('reranking') > corpus.idfMap.get('rag'));

  const v1 = computeTfIdfVector(['rag', 'retrieval', 'reranking'], corpus);
  const v2 = computeTfIdfVector(['rag', 'retrieval', 'reranking'], corpus);
  const v3 = computeTfIdfVector(['cnn', 'yolo', 'lidar'], corpus);
  assert.ok(Math.abs(computeCosineSimilarity(v1, v2) - 1) < 1e-6);
  assert.equal(computeCosineSimilarity(v1, v3), 0);
}

// 3. Caption hash detects changes deterministically
{
  const h1 = computeCaptionHash('Attention is all you need');
  const h2 = computeCaptionHash('Attention is all you need');
  const h3 = computeCaptionHash('Attention is all you need v2');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
}

// 4. End-to-end analysis with real caption samples
const samplePosts = [
  {
    post_id: 'p1',
    description:
      'Bikin data sintetis dg metode Evol-Instruct dan Retrieval-Augmented Generation (RAG) #syntheticdata #llm',
  },
  {
    post_id: 'p2',
    description:
      'Reduksi dimensi menggunakan PCA (Principal Component Analysis) sebelum visualisasi fitur',
  },
  {
    post_id: 'p3',
    description: 'Di antara LoRA dan QLoRA untuk fine-tuning hemat memori dengan LoRA Adapter',
  },
  {
    post_id: 'p4',
    description: 'Sewa kursi roda dan bed crank hanya di Joyoalkes Solo Raya',
  },
];

const results = analyzePostsWithSharedCorpus(samplePosts, topics);

// p1 should match both Synthetic Data and RAG
const p1Slugs = results.find((r) => r.postId === 'p1').matches.map((m) => m.topic.slug);
assert.ok(p1Slugs.includes('genai-synthetic-data'), `p1 expected genai-synthetic-data, got ${p1Slugs}`);
assert.ok(p1Slugs.some((s) => s.startsWith('rag-')), `p1 expected rag-* topic, got ${p1Slugs}`);

// p2 should map PCA to dimensionality-reduction, NOT unsupervised-clustering
const p2Slugs = results.find((r) => r.postId === 'p2').matches.map((m) => m.topic.slug);
assert.equal(p2Slugs[0], 'dimensionality-reduction', `p2 top topic should be dimensionality-reduction, got ${p2Slugs}`);
assert.ok(!p2Slugs.includes('unsupervised-clustering'), 'PCA must NOT map to clustering');

// p3 should map LoRA/QLoRA to llm-peft-lora-qlora
const p3Slugs = results.find((r) => r.postId === 'p3').matches.map((m) => m.topic.slug);
assert.equal(p3Slugs[0], 'llm-peft-lora-qlora');

// p4 (non-AI Joyoalkes) should produce 0 matches
const p4Matches = results.find((r) => r.postId === 'p4').matches;
assert.equal(p4Matches.length, 0, `Expected 0 matches for non-AI post, got ${p4Matches.length}`);

console.log('ALL COMPASS ENGINE UNIT TESTS PASSED (4/4 assertions groups)');
console.log('\nContoh Hasil Analisis:');
for (const r of results) {
  console.log(
    `- [${r.postId}] hash=${r.captionHash} ->`,
    r.matches.map((m) => `${m.topic.name} (score=${m.similarityScore}, terms=[${m.matchedTerms.join(', ')}])`)
  );
}
