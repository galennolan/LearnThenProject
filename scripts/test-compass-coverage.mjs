import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';

const result = await esbuild.build({
  stdin: {
    contents: `
      export * from './src/lib/compassCurriculumSeed.ts';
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
  mergeAutoMatchesPreservingManual,
  applyConfirmMatch,
  applyRejectMatch,
  computeCurriculumCoverage,
} = mod.exports;

const topics = buildDefaultCurriculumTopics();
const posts = [
  {
    post_id: 'p1',
    description: 'Bikin data sintetis dg metode Evol-Instruct dan Retrieval-Augmented Generation (RAG)',
  },
  {
    post_id: 'p2',
    description: 'Attention is all you need dan Softmax dalam Transformer',
  },
  {
    post_id: 'p3',
    description: 'Di antara LoRA dan QLoRA pada LoRA Adapter',
  },
];

let matches = mergeAutoMatchesPreservingManual([], posts, topics, 'run_cov_1');

// Auto-confirm rule: matches with similarity_score > 0.40 are directly 'confirmed' (covered),
// while matches with 0.18 <= score <= 0.40 stay 'pending' (needs_review).
const beforeConfirm = computeCurriculumCoverage(topics, matches);
assert.equal(beforeConfirm.totalTargetTopics, 36, 'Must only count 36 leaf topics, not 9 parent domains');
assert.ok(
  matches.every((m) =>
    m.similarity_score > 0.4 ? m.validation_status === 'confirmed' : m.validation_status === 'pending'
  ),
  'Score > 40% must be auto-confirmed, <= 40% must remain pending'
);
assert.ok(beforeConfirm.coveredTopics >= 2, 'High-score (>40%) matches should be auto-covered');

// Confirm p2's Transformer match and p3's LoRA match explicitly as well
const transformerTopic = topics.find((t) => t.slug === 'llm-transformer-attention');
const loraTopic = topics.find((t) => t.slug === 'llm-peft-lora-qlora');
matches = applyConfirmMatch(matches, 'p2', transformerTopic.id);
matches = applyConfirmMatch(matches, 'p3', loraTopic.id);

// Reject all matches on p1 -> should not count as covered or needs_review
const p1Matches = matches.filter((m) => m.post_id === 'p1');
for (const m of p1Matches) {
  matches = applyRejectMatch(matches, m.post_id, m.topic_id);
}

const afterConfirm = computeCurriculumCoverage(topics, matches);
assert.equal(afterConfirm.coveredTopics, 2);
assert.equal(
  afterConfirm.overallCoveragePct,
  Number(((2 / 36) * 100).toFixed(2)),
  'Coverage denominator must be total target topics (36), not post count'
);

const llmDomain = afterConfirm.domainSummaries.find((d) => d.domainSlug === 'large-language-models');
assert.equal(llmDomain.totalTopics, 4);
assert.equal(llmDomain.coveredCount, 2);
assert.equal(llmDomain.coveragePct, 50);

// Filter by allowedPostIds = {'p2'} only -> coverage drops to 1/36
const filtered = computeCurriculumCoverage(topics, matches, new Set(['p2']));
assert.equal(filtered.coveredTopics, 1);

console.log('ALL PHASE 6 COVERAGE UNIT TESTS PASSED (5/5 assertions)');
console.log('\nContoh Hasil Coverage per Domain:');
for (const d of afterConfirm.domainSummaries) {
  console.log(
    `- ${d.domainName}: ${d.coveredCount}/${d.totalTopics} covered (${d.coveragePct}%), review=${d.needsReviewCount}, gap=${d.gapCount}`
  );
}
