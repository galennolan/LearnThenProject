import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import { createRequire } from 'node:module';

const result = await esbuild.build({
  stdin: {
    contents: `
      export * from './src/lib/compassCurriculumSeed.ts';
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
  applyAddManualTopicMatch,
  applyChangeMatchTopic,
} = mod.exports;

const topics = buildDefaultCurriculumTopics();
const posts = [
  {
    post_id: 'post_1',
    description: 'Bikin data sintetis dg metode Evol-Instruct dan RAG #syntheticdata #llm',
  },
  {
    post_id: 'post_2',
    description: 'Attention is all you need dalam arsitektur Transformer',
  },
];

// 1. Initial auto mapping
let matches = mergeAutoMatchesPreservingManual([], posts, topics, 'run_1');
assert.ok(matches.length >= 2, 'Expected auto matches');
assert.ok(
  matches.every(
    (m) =>
      m.mapping_source === 'auto' &&
      m.validation_status === (m.similarity_score > 0.4 ? 'confirmed' : 'pending')
  )
);
assert.ok(matches.every((m) => m.run_id === 'run_1' && m.algorithm_version && m.caption_hash));

// 2. Confirm one match on post_1
const p1First = matches.find((m) => m.post_id === 'post_1');
matches = applyConfirmMatch(matches, p1First.post_id, p1First.topic_id);
assert.equal(
  matches.find((m) => m.post_id === p1First.post_id && m.topic_id === p1First.topic_id).validation_status,
  'confirmed'
);

// 3. Reject another match on post_1 if present, else on post_2
const p2First = matches.find((m) => m.post_id === 'post_2');
matches = applyRejectMatch(matches, p2First.post_id, p2First.topic_id);
assert.equal(
  matches.find((m) => m.post_id === p2First.post_id && m.topic_id === p2First.topic_id).validation_status,
  'rejected'
);

// 4. Add another manual topic to post_1
const manualTopic = topics.find((t) => t.slug === 'rag-evaluation-grounding');
matches = applyAddManualTopicMatch(matches, posts[0], manualTopic.id);
const addedManual = matches.find(
  (m) => m.post_id === 'post_1' && m.topic_id === manualTopic.id
);
assert.equal(addedManual.mapping_source, 'manual');
assert.equal(addedManual.validation_status, 'confirmed');

// 5. Change topic on post_2 to a different topic
const newTopicForP2 = topics.find((t) => t.is_leaf && t.id !== p2First.topic_id);
matches = applyChangeMatchTopic(matches, posts[1], p2First.topic_id, newTopicForP2.id);

// 6. Re-run auto mapping with run_2 -> manual/confirmed/rejected MUST stay intact
const afterRerun = mergeAutoMatchesPreservingManual(matches, posts, topics, 'run_2');

const confirmedCheck = afterRerun.find(
  (m) => m.post_id === p1First.post_id && m.topic_id === p1First.topic_id
);
assert.equal(confirmedCheck.validation_status, 'confirmed');
assert.equal(confirmedCheck.run_id, 'run_1', 'Confirmed match must not be overwritten by run_2');

const rejectedCheck = afterRerun.find(
  (m) => m.post_id === p2First.post_id && m.topic_id === p2First.topic_id
);
assert.equal(rejectedCheck.validation_status, 'rejected', 'Rejected match must remain rejected');

const manualCheck = afterRerun.find(
  (m) => m.post_id === 'post_1' && m.topic_id === manualTopic.id
);
assert.equal(manualCheck.mapping_source, 'manual');
assert.equal(manualCheck.validation_status, 'confirmed');

console.log('ALL PHASE 5 TOPIC MAPPING UNIT TESTS PASSED (6/6 checks)');
