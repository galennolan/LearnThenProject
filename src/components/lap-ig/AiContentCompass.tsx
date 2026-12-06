import { useEffect, useMemo, useState } from 'react';
import { computeCurriculumCoverage } from '../../lib/compassCoverage';
import { COMPASS_ALGORITHM_VERSION } from '../../lib/compassTextEngine';
import {
  applyAddManualTopicMatch,
  applyChangeMatchTopic,
  applyConfirmMatch,
  applyRejectMatch,
  ensureCurriculumTopics,
  ensurePostsInSupabase,
  listCoverageRuns,
  listPostTopicMatches,
  mergeAutoMatchesPreservingManual,
  persistMatches,
  saveCoverageRun,
} from '../../services/compass';
import { useToast } from '../../hooks/useToast';
import type { IgPostItem } from '../../types/lapIg';
import type {
  CoverageAnalysisRun,
  KnowledgeTopicWithTerms,
  PostTopicMatch,
  TopicCoverageResult,
  TopicCoverageStatus,
} from '../../types/compass';
import { Button, Card, EmptyState, Loading, SecondaryButton, SelectInput, TextInput } from '../ui';

interface AiContentCompassProps {
  posts: IgPostItem[];
  accounts: Array<{ username: string; account_name: string; count: number }>;
}

const STATUS_META: Record<
  TopicCoverageStatus,
  { label: string; badgeCls: string }
> = {
  covered: {
    label: 'Covered',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  needs_review: {
    label: 'Perlu Review',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  gap: {
    label: 'Belum Dibahas',
    badgeCls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export function AiContentCompass({ posts, accounts }: AiContentCompassProps) {
  const { push } = useToast();
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  const [topics, setTopics] = useState<KnowledgeTopicWithTerms[]>([]);
  const [matches, setMatches] = useState<PostTopicMatch[]>([]);
  const [runs, setRuns] = useState<CoverageAnalysisRun[]>([]);

  // Filters (default: 3 bulan terakhir / 90 hari)
  const currentYear = new Date().getFullYear();
  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [periodPreset, setPeriodPreset] = useState<string>('LAST_90_DAYS');
  const [dateFrom, setDateFrom] = useState<string>(() => {
    const start = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    return start.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [statusFilter, setStatusFilter] = useState<'all' | TopicCoverageStatus>('all');
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [showRuns, setShowRuns] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [loadedTopics, loadedMatches, loadedRuns] = await Promise.all([
          ensureCurriculumTopics(),
          listPostTopicMatches(),
          listCoverageRuns(),
        ]);
        if (!active) return;
        setTopics(loadedTopics);
        setMatches(loadedMatches);
        setRuns(loadedRuns);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      const yr = (p.published_at || '').slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [posts]);

  const applyPeriodPreset = (preset: string) => {
    setPeriodPreset(preset);
    if (preset === 'ALL') {
      setDateFrom('');
      setDateTo('');
    } else if (preset === 'LAST_90_DAYS') {
      const end = new Date();
      const start = new Date(end.getTime() - 90 * 24 * 60 * 60 * 1000);
      setDateFrom(start.toISOString().slice(0, 10));
      setDateTo(end.toISOString().slice(0, 10));
    } else if (preset === 'THIS_YEAR') {
      setDateFrom(`${currentYear}-01-01`);
      setDateTo(`${currentYear}-12-31`);
    } else if (preset === 'LAST_YEAR') {
      setDateFrom(`${currentYear - 1}-01-01`);
      setDateTo(`${currentYear - 1}-12-31`);
    } else if (preset.startsWith('YEAR:')) {
      const yr = preset.slice(5);
      setDateFrom(`${yr}-01-01`);
      setDateTo(`${yr}-12-31`);
    }
  };

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (accountFilter !== 'ALL' && p.username !== accountFilter) return false;
      const postDate = (p.published_at || '').slice(0, 10);
      if (dateFrom && postDate && postDate < dateFrom) return false;
      if (dateTo && postDate && postDate > dateTo) return false;
      return true;
    });
  }, [posts, accountFilter, dateFrom, dateTo]);

  const allowedPostIds = useMemo(
    () => new Set(filteredPosts.map((p) => p.post_id)),
    [filteredPosts]
  );

  const postMap = useMemo(
    () => new Map(posts.map((p) => [p.post_id, p])),
    [posts]
  );

  const report = useMemo(
    () => computeCurriculumCoverage(topics, matches, allowedPostIds),
    [topics, matches, allowedPostIds]
  );

  const leafTopics = useMemo(
    () => topics.filter((t) => t.is_leaf && t.is_active).sort((a, b) => a.sort_order - b.sort_order),
    [topics]
  );

  const filteredTopicResults = useMemo(() => {
    return report.topicResults.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (domainFilter !== 'ALL' && r.domainName !== domainFilter) return false;
      return true;
    });
  }, [report.topicResults, statusFilter, domainFilter]);

  const selectedTopicResult = useMemo(
    () => report.topicResults.find((r) => r.topic.id === selectedTopicId) ?? null,
    [report.topicResults, selectedTopicId]
  );

  const handleRunAnalysis = async () => {
    if (filteredPosts.length === 0) {
      push('Tidak ada postingan pada filter saat ini untuk dianalisis.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      await ensurePostsInSupabase(filteredPosts);
      const runId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `run-${Date.now()}`;

      const nextMatches = mergeAutoMatchesPreservingManual(
        matches,
        filteredPosts,
        topics,
        runId
      );
      const nextReport = computeCurriculumCoverage(topics, nextMatches, allowedPostIds);

      const newRun: CoverageAnalysisRun = {
        id: runId,
        algorithm_version: COMPASS_ALGORITHM_VERSION,
        account_filter: accountFilter === 'ALL' ? null : accountFilter,
        date_from: dateFrom || null,
        date_to: dateTo || null,
        total_posts_analyzed: filteredPosts.length,
        total_target_topics: nextReport.totalTargetTopics,
        covered_topics: nextReport.coveredTopics,
        needs_review_topics: nextReport.needsReviewTopics,
        gap_topics: nextReport.gapTopics,
        overall_coverage_pct: nextReport.overallCoveragePct,
        created_at: new Date().toISOString(),
      };

      await persistMatches(nextMatches);
      const savedRun = await saveCoverageRun(newRun);

      setMatches(nextMatches);
      setRuns((prev) => [savedRun, ...prev]);
      push(
        `Analisis selesai: ${nextReport.coveredTopics} covered, ${nextReport.needsReviewTopics} perlu review.`
      );
    } catch (e) {
      push(e instanceof Error ? e.message : 'Gagal menjalankan analisis.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateMatchesState = async (next: PostTopicMatch[], toastMsg: string) => {
    setMatches(next);
    await persistMatches(next);
    push(toastMsg);
  };

  if (loading) return <Loading text="Memuat AI Content Compass..." />;

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">AI Content Compass</h2>
            <p className="text-xs text-slate-500">
              Pemetaan TF-IDF & Cosine Similarity terhadap {report.totalTargetTopics} topik kurikulum AI (Match Score &gt; 40% otomatis masuk tanpa verifikasi).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton
              type="button"
              onClick={() => setShowRuns((p) => !p)}
              className="text-xs py-2 px-3"
            >
              {showRuns ? 'Tutup Riwayat' : `Riwayat (${runs.length})`}
            </SecondaryButton>
            <Button
              type="button"
              onClick={handleRunAnalysis}
              disabled={analyzing || filteredPosts.length === 0}
              className="text-xs py-2 px-4"
            >
              {analyzing ? 'Menganalisis...' : `Analisis ${filteredPosts.length} Postingan`}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
          <SelectInput
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="py-2 text-xs"
          >
            <option value="ALL">Semua Akun ({posts.length} post)</option>
            {accounts.map((a) => (
              <option key={a.username} value={a.username}>
                @{a.username} ({a.count} post)
              </option>
            ))}
          </SelectInput>
          <SelectInput
            value={periodPreset}
            onChange={(e) => applyPeriodPreset(e.target.value)}
            className="py-2 text-xs"
          >
            <option value="ALL">Semua Periode</option>
            <option value="LAST_90_DAYS">3 Bulan Terakhir (90 Hari)</option>
            <option value="THIS_YEAR">Tahun Ini ({currentYear})</option>
            <option value="LAST_YEAR">Tahun Kemarin ({currentYear - 1})</option>
            {availableYears.map((yr) => (
              <option key={yr} value={`YEAR:${yr}`}>
                Tahun {yr}
              </option>
            ))}
          </SelectInput>
          <TextInput
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPeriodPreset('CUSTOM');
              setDateFrom(e.target.value);
            }}
            className="py-2 text-xs"
            aria-label="Dari tanggal"
          />
          <TextInput
            type="date"
            value={dateTo}
            onChange={(e) => {
              setPeriodPreset('CUSTOM');
              setDateTo(e.target.value);
            }}
            className="py-2 text-xs"
            aria-label="Sampai tanggal"
          />
        </div>
      </Card>

      {/* Riwayat Analisis (Opsional / Collapsible) */}
      {showRuns && (
        <Card className="p-4 space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Riwayat Analisis Coverage
          </p>
          {runs.length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada riwayat analisis tersimpan.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 pr-3">Akun</th>
                    <th className="py-2 pr-3 text-right">Post</th>
                    <th className="py-2 pr-3 text-right">Covered</th>
                    <th className="py-2 pr-3 text-right">Review</th>
                    <th className="py-2 text-right">Coverage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {runs.slice(0, 8).map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 text-slate-700">
                        {new Date(r.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {r.account_filter ? `@${r.account_filter}` : 'Semua Akun'}
                      </td>
                      <td className="py-2 pr-3 text-right">{r.total_posts_analyzed}</td>
                      <td className="py-2 pr-3 text-right text-emerald-700 font-semibold">
                        {r.covered_topics}
                      </td>
                      <td className="py-2 pr-3 text-right text-amber-700">
                        {r.needs_review_topics}
                      </td>
                      <td className="py-2 text-right font-bold text-slate-900">
                        {r.overall_coverage_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* 4 Kartu KPI Ringkas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 space-y-1.5">
          <span className="text-[11px] font-medium text-slate-500">Overall Coverage</span>
          <p className="text-2xl font-bold tabular-nums text-indigo-600">
            {report.overallCoveragePct}%
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${Math.min(100, report.overallCoveragePct)}%` }}
            />
          </div>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Topik Covered</span>
          <p className="text-2xl font-bold tabular-nums text-emerald-700">
            {report.coveredTopics}
          </p>
          <span className="text-[11px] text-slate-500">
            Dari {report.totalTargetTopics} topik target
          </span>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Perlu Review</span>
          <p className="text-2xl font-bold tabular-nums text-amber-700">
            {report.needsReviewTopics}
          </p>
          <span className="text-[11px] text-slate-500">Menunggu konfirmasi manual</span>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Gap / Belum Dibahas</span>
          <p className="text-2xl font-bold tabular-nums text-slate-900">
            {report.gapTopics}
          </p>
          <span className="text-[11px] text-slate-500">Ide materi berikutnya</span>
        </Card>
      </div>

      {/* Layout 2 Kolom: Kiri Coverage per Domain, Kanan Daftar Topik + Detail Post */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Coverage per Domain */}
        <Card className="lg:col-span-4 p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900">Coverage per Domain</h3>
            {domainFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setDomainFilter('ALL')}
                className="text-xs text-slate-500 underline hover:text-slate-800"
              >
                Reset
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {report.domainSummaries.map((d) => {
              const active = domainFilter === d.domainName;
              return (
                <button
                  key={d.domainSlug}
                  type="button"
                  onClick={() =>
                    setDomainFilter((prev) => (prev === d.domainName ? 'ALL' : d.domainName))
                  }
                  className={`w-full text-left rounded-lg border p-2.5 transition space-y-1.5 ${
                    active
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200/80 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">{d.domainName}</span>
                    <span className="tabular-nums font-bold text-slate-900 shrink-0">
                      {d.coveredCount}/{d.totalTopics} ({d.coveragePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${Math.min(100, d.coveragePct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Daftar Topik & Validasi Post */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
                {(
                  [
                    { id: 'all', label: `Semua (${report.totalTargetTopics})` },
                    { id: 'needs_review', label: `Review (${report.needsReviewTopics})` },
                    { id: 'covered', label: `Covered (${report.coveredTopics})` },
                    { id: 'gap', label: `Gap (${report.gapTopics})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStatusFilter(t.id)}
                    className={`rounded-md px-2.5 py-1 transition ${
                      statusFilter === t.id
                        ? 'bg-white text-slate-900 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTopicResults.length === 0 ? (
              <EmptyState
                title="Tidak ada topik pada filter ini"
                desc="Coba pilih status atau domain lain."
              />
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto pr-1">
                {filteredTopicResults.map((res) => (
                  <TopicRow
                    key={res.topic.id}
                    result={res}
                    isSelected={selectedTopicId === res.topic.id}
                    onSelect={() =>
                      setSelectedTopicId((prev) =>
                        prev === res.topic.id ? null : res.topic.id
                      )
                    }
                  />
                ))}
              </div>
            )}
          </Card>

          {/* Panel Detail Post per Topik & Validasi Manual */}
          {selectedTopicResult && (
            <TopicPostsPanel
              result={selectedTopicResult}
              matches={matches}
              postMap={postMap}
              allowedPostIds={allowedPostIds}
              leafTopics={leafTopics}
              posts={filteredPosts}
              onConfirm={(postId, topicId) =>
                updateMatchesState(
                  applyConfirmMatch(matches, postId, topicId),
                  'Topik dikonfirmasi.'
                )
              }
              onReject={(postId, topicId) =>
                updateMatchesState(
                  applyRejectMatch(matches, postId, topicId),
                  'Kecocokan topik ditolak.'
                )
              }
              onChangeTopic={(post, oldTopicId, newTopicId) =>
                updateMatchesState(
                  applyChangeMatchTopic(matches, post, oldTopicId, newTopicId),
                  'Topik postingan diubah secara manual.'
                )
              }
              onAddTopic={(post, topicId) =>
                updateMatchesState(
                  applyAddManualTopicMatch(matches, post, topicId),
                  'Topik tambahan ditambahkan secara manual.'
                )
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}

function TopicRow({
  result,
  isSelected,
  onSelect,
}: {
  result: TopicCoverageResult;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const meta = STATUS_META[result.status];

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left py-3 px-2.5 flex items-center justify-between gap-3 transition rounded-lg ${
        isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
      }`}
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 truncate">{result.topic.name}</p>
        <p className="text-[11px] text-slate-500">
          {result.domainName} · Confirmed: {result.confirmedCount} · Review: {result.pendingCount}
        </p>
      </div>
      <span
        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeCls}`}
      >
        {meta.label}
      </span>
    </button>
  );
}

function TopicPostsPanel({
  result,
  matches,
  postMap,
  allowedPostIds,
  leafTopics,
  posts,
  onConfirm,
  onReject,
  onChangeTopic,
  onAddTopic,
}: {
  result: TopicCoverageResult;
  matches: PostTopicMatch[];
  postMap: Map<string, IgPostItem>;
  allowedPostIds: Set<string>;
  leafTopics: KnowledgeTopicWithTerms[];
  posts: IgPostItem[];
  onConfirm: (postId: string, topicId: string) => void;
  onReject: (postId: string, topicId: string) => void;
  onChangeTopic: (
    post: { post_id: string; description: string },
    oldTopicId: string,
    newTopicId: string
  ) => void;
  onAddTopic: (post: { post_id: string; description: string }, topicId: string) => void;
}) {
  const [manualPostId, setManualPostId] = useState(posts[0]?.post_id ?? '');

  const topicMatches = matches
    .filter((m) => m.topic_id === result.topic.id && allowedPostIds.has(m.post_id))
    .sort((a, b) => b.similarity_score - a.similarity_score);

  return (
    <Card className="p-4 space-y-4 border-slate-300">
      <div className="border-b border-slate-100 pb-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {result.domainName}
        </span>
        <h3 className="text-base font-bold text-slate-900">{result.topic.name}</h3>
        <p className="text-xs text-slate-600 mt-0.5">{result.topic.learning_outcome}</p>
      </div>

      {/* Daftar post yang terpetakan ke topik ini */}
      {topicMatches.length === 0 ? (
        <p className="text-xs text-slate-500">
          Belum ada postingan yang terpetakan ke topik ini. Anda bisa mengaitkan postingan secara manual di bawah.
        </p>
      ) : (
        <div className="space-y-3">
          {topicMatches.map((m) => {
            const post = postMap.get(m.post_id);
            if (!post) return null;
            return (
              <div
                key={`${m.post_id}::${m.topic_id}`}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800">
                    @{post.username} · {post.publishedWibDisplay}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700">
                      Match Score: {(m.similarity_score * 100).toFixed(0)}%
                    </span>
                    <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                      {m.mapping_source === 'manual' ? 'Manual' : 'Otomatis'} · {m.validation_status}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-800 leading-relaxed line-clamp-3 whitespace-pre-wrap">
                  {post.description}
                </p>

                {m.matched_terms.length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    Kata kunci cocok: {m.matched_terms.join(', ')}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70">
                  {m.validation_status !== 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => onConfirm(m.post_id, m.topic_id)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 transition"
                    >
                      Konfirmasi
                    </button>
                  )}
                  {m.validation_status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => onReject(m.post_id, m.topic_id)}
                      className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 transition"
                    >
                      Tolak
                    </button>
                  )}
                  <SelectInput
                    value={m.topic_id}
                    onChange={(e) => onChangeTopic(post, m.topic_id, e.target.value)}
                    className="w-auto py-1 text-xs"
                    aria-label="Ubah topik"
                  >
                    {leafTopics.map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        Pindah ke: {lt.name}
                      </option>
                    ))}
                  </SelectInput>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Kaitkan postingan manual ke topik ini */}
      {posts.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
          <SelectInput
            value={manualPostId}
            onChange={(e) => setManualPostId(e.target.value)}
            className="py-1.5 text-xs flex-1"
          >
            {posts.map((p) => (
              <option key={p.post_id} value={p.post_id}>
                @{p.username} — {p.title.slice(0, 65)}
              </option>
            ))}
          </SelectInput>
          <SecondaryButton
            type="button"
            onClick={() => {
              const target = postMap.get(manualPostId);
              if (target) onAddTopic(target, result.topic.id);
            }}
            className="py-1.5 px-3 text-xs shrink-0"
          >
            + Kaitkan Post Ini
          </SecondaryButton>
        </div>
      )}
    </Card>
  );
}
