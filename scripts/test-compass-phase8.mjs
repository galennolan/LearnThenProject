import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';

const result = await esbuild.build({
  stdin: {
    contents: `
      export * from './src/lib/compassCurriculumSeed.ts';
      export * from './src/lib/compassTextEngine.ts';
      export * from './src/lib/compassCoverage.ts';
      export * from './src/services/compass.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  define: {
    'import.meta.env': JSON.stringify({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    }),
  },
});

globalThis.WebSocket = globalThis.WebSocket || class {};
const mod = { exports: {} };
const require = createRequire(import.meta.url);
const fn = new Function('exports', 'require', 'module', result.outputFiles[0].text);
fn(mod.exports, require, mod);

const {
  buildDefaultCurriculumTopics,
  analyzePostsWithSharedCorpus,
  computeCaptionHash,
  computeCurriculumCoverage,
  mergeAutoMatchesPreservingManual,
  applyConfirmMatch,
} = mod.exports;

const topics = buildDefaultCurriculumTopics();

// 1. Manually labeled dataset for accuracy & threshold calibration
const labeledSamples = [
  { post_id: 's1', description: 'Matrix multiplication dan dot product dalam vector geometry', expectedSlug: 'linear-algebra-vectors' },
  { post_id: 's2', description: 'Turunan, chain rule, dan gradient terhadap cost function', expectedSlug: 'calculus-derivatives-optimization' },
  { post_id: 's3', description: 'Reduksi dimensi dengan PCA sebelum visualisasi data', expectedSlug: 'dimensionality-reduction' },
  { post_id: 's4', description: 'Stratified k fold cross validation dan hyperparameter exploration', expectedSlug: 'model-eval-cv-hyperparam' },
  { post_id: 's5', description: 'LiDAR vs CNN dan YOLO untuk object detection di autonomous car', expectedSlug: 'cnn-computer-vision' },
  { post_id: 's6', description: 'Step pertama fine tune BERT dengan tokenizer dan data collator', expectedSlug: 'nlp-bert-finetuning' },
  { post_id: 's7', description: 'Key, Value, Query dan Softmax dalam self-attention Transformer', expectedSlug: 'llm-transformer-attention' },
  { post_id: 's8', description: 'Perbedaan LoRA dan QLoRA pada LoRA adapter', expectedSlug: 'llm-peft-lora-qlora' },
  { post_id: 's9', description: 'Reranking dan context augmentation dalam sistem RAG', expectedSlug: 'rag-reranking-augmentation' },
  { post_id: 's10', description: 'Tool use, function calling, dan MCP untuk AI agent', expectedSlug: 'agent-tools-mcp' },
  { post_id: 's11', description: 'Pendekatan prediktif VL JEPA pada vision language model', expectedSlug: 'genai-vlm-jepa' },
  { post_id: 's12', description: 'Sewa kursi roda dan bed pasien area Solo Raya siap kirim', expectedSlug: null },
];

console.log('=== 1. Threshold Calibration ===');
for (const threshold of [0.15, 0.18, 0.22, 0.28]) {
  const res = analyzePostsWithSharedCorpus(labeledSamples, topics, { minScore: threshold });
  let correct = 0;
  for (const sample of labeledSamples) {
    const found = res.find((r) => r.postId === sample.post_id);
    const slugs = (found?.matches ?? []).map((m) => m.topic.slug);
    if (sample.expectedSlug === null) {
      if (slugs.length === 0) correct++;
    } else if (slugs.includes(sample.expectedSlug)) {
      correct++;
    }
  }
  const acc = Math.round((correct / labeledSamples.length) * 100);
  console.log(`Threshold ${threshold.toFixed(2)}: ${correct}/${labeledSamples.length} (${acc}%)`);
  if (threshold === 0.18) {
    assert.ok(acc >= 90, `Expected >= 90% accuracy at threshold 0.18, got ${acc}%`);
  }
}

// 2. Caption change & Reprocessing
const originalPost = [{ post_id: 'edit_1', description: 'Membahas PCA dan reduksi dimensi' }];
const updatedPost = [{ post_id: 'edit_1', description: 'Membahas LoRA dan QLoRA untuk LLM' }];
const hBefore = computeCaptionHash(originalPost[0].description);
const hAfter = computeCaptionHash(updatedPost[0].description);
assert.notEqual(hBefore, hAfter);

let mState = mergeAutoMatchesPreservingManual([], originalPost, topics, 'r1');
mState = mergeAutoMatchesPreservingManual(mState, updatedPost, topics, 'r2');
assert.ok(mState.some((m) => m.caption_hash === hAfter), 'Reprocessing should reflect updated caption hash');

// 3. Taxonomy change (deactivating a topic removes it from target denominator)
const modifiedTopics = topics.map((t) =>
  t.slug === 'mlops-data-quality' ? { ...t, is_active: false } : t
);
const covMod = computeCurriculumCoverage(modifiedTopics, []);
assert.equal(covMod.totalTargetTopics, 35);

// 4. No duplicate (post_id, topic_id) on repeated merges + manual preservation
const pConfirmed = applyConfirmMatch(mState, 'edit_1', mState[0].topic_id);
const rerun = mergeAutoMatchesPreservingManual(pConfirmed, updatedPost, topics, 'r3');
const keySet = new Set(rerun.map((m) => `${m.post_id}::${m.topic_id}`));
assert.equal(keySet.size, rerun.length, 'No duplicate (post_id, topic_id) allowed');

// 5. Performance benchmark: 100 & 1,000 posts
const makePosts = (count) =>
  Array.from({ length: count }, (_, idx) => ({
    post_id: `bench_${idx}`,
    description: labeledSamples[idx % labeledSamples.length].description + ` bagian ke-${idx}`,
  }));

for (const count of [100, 1000]) {
  const batch = makePosts(count);
  const t0 = performance.now();
  const batchRes = analyzePostsWithSharedCorpus(batch, topics);
  const t1 = performance.now();
  const elapsedMs = Math.round(t1 - t0);
  console.log(`Benchmark ${count} posts: ${elapsedMs} ms (${batchRes.length} analyzed)`);
  assert.ok(elapsedMs < 3000, `Expected ${count} posts to finish < 3000ms, got ${elapsedMs}ms`);
}

console.log('\nALL PHASE 8 TESTS PASSED');
