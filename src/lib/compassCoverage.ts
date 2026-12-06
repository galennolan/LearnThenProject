import type {
  DomainCoverageSummary,
  KnowledgeTopicWithTerms,
  PostTopicMatch,
  TopicCoverageResult,
  TopicCoverageStatus,
} from '../types/compass';

export interface CoverageReport {
  totalTargetTopics: number;
  coveredTopics: number;
  needsReviewTopics: number;
  gapTopics: number;
  overallCoveragePct: number;
  domainSummaries: DomainCoverageSummary[];
  topicResults: TopicCoverageResult[];
  coveredList: TopicCoverageResult[];
  needsReviewList: TopicCoverageResult[];
  gapList: TopicCoverageResult[];
}

/**
 * Menghitung coverage kurikulum pada level leaf subtopic (parent domain tidak dihitung ganda).
 * Pembagi coverage adalah jumlah total topik target, BUKAN jumlah postingan.
 * Kedalaman/status 'covered' ditentukan dari kecukupan match terkonfirmasi (confirmed >= target_posts),
 * bukan semata-mata dari nilai cosine similarity.
 */
export function computeCurriculumCoverage(
  topics: KnowledgeTopicWithTerms[],
  matches: PostTopicMatch[],
  allowedPostIds?: Set<string>
): CoverageReport {
  const domainMap = new Map<string, KnowledgeTopicWithTerms>();
  for (const t of topics) {
    if (!t.is_leaf && t.is_active) {
      domainMap.set(t.id, t);
    }
  }

  const leafTopics = topics
    .filter((t) => t.is_leaf && t.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);

  // Kelompokkan match per topic_id (hanya untuk post yang masuk filter aktif bila disetel)
  const matchesByTopic = new Map<string, PostTopicMatch[]>();
  for (const m of matches) {
    if (allowedPostIds && !allowedPostIds.has(m.post_id)) continue;
    const arr = matchesByTopic.get(m.topic_id) ?? [];
    arr.push(m);
    matchesByTopic.set(m.topic_id, arr);
  }

  const topicResults: TopicCoverageResult[] = [];
  const domainBuckets = new Map<
    string,
    {
      domainSlug: string;
      domainName: string;
      sortOrder: number;
      totalTopics: number;
      coveredCount: number;
      needsReviewCount: number;
      gapCount: number;
    }
  >();

  for (const topic of leafTopics) {
    const parent = topic.parent_topic_id ? domainMap.get(topic.parent_topic_id) : undefined;
    const domainSlug = parent?.slug ?? topic.parent_slug ?? 'uncategorized';
    const domainName = parent?.name ?? 'Lainnya';

    const topicMatches = matchesByTopic.get(topic.id) ?? [];
    let confirmedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    let bestScore = 0;
    const matchedPostIds: string[] = [];

    for (const m of topicMatches) {
      if (m.validation_status === 'confirmed') {
        confirmedCount++;
        matchedPostIds.push(m.post_id);
        if (m.similarity_score > bestScore) bestScore = m.similarity_score;
      } else if (m.validation_status === 'pending') {
        pendingCount++;
        matchedPostIds.push(m.post_id);
        if (m.similarity_score > bestScore) bestScore = m.similarity_score;
      } else {
        rejectedCount++;
      }
    }

    const requiredPosts = Math.max(1, topic.target_posts || 1);
    let status: TopicCoverageStatus;
    if (confirmedCount >= requiredPosts) {
      status = 'covered';
    } else if (confirmedCount > 0 || pendingCount > 0) {
      status = 'needs_review';
    } else {
      status = 'gap';
    }

    const result: TopicCoverageResult = {
      topic,
      domainName,
      status,
      confirmedCount,
      pendingCount,
      rejectedCount,
      bestScore: Number(bestScore.toFixed(4)),
      matchedPostIds,
    };
    topicResults.push(result);

    const bucket = domainBuckets.get(domainSlug) ?? {
      domainSlug,
      domainName,
      sortOrder: parent?.sort_order ?? 999,
      totalTopics: 0,
      coveredCount: 0,
      needsReviewCount: 0,
      gapCount: 0,
    };
    bucket.totalTopics += 1;
    if (status === 'covered') bucket.coveredCount += 1;
    else if (status === 'needs_review') bucket.needsReviewCount += 1;
    else bucket.gapCount += 1;
    domainBuckets.set(domainSlug, bucket);
  }

  const totalTargetTopics = topicResults.length;
  const coveredList = topicResults.filter((r) => r.status === 'covered');
  const needsReviewList = topicResults.filter((r) => r.status === 'needs_review');
  const gapList = topicResults.filter((r) => r.status === 'gap');

  const overallCoveragePct =
    totalTargetTopics > 0
      ? Number(((coveredList.length / totalTargetTopics) * 100).toFixed(2))
      : 0;

  const domainSummaries: DomainCoverageSummary[] = Array.from(domainBuckets.values())
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((b) => ({
      domainSlug: b.domainSlug,
      domainName: b.domainName,
      totalTopics: b.totalTopics,
      coveredCount: b.coveredCount,
      needsReviewCount: b.needsReviewCount,
      gapCount: b.gapCount,
      coveragePct:
        b.totalTopics > 0
          ? Number(((b.coveredCount / b.totalTopics) * 100).toFixed(2))
          : 0,
    }));

  return {
    totalTargetTopics,
    coveredTopics: coveredList.length,
    needsReviewTopics: needsReviewList.length,
    gapTopics: gapList.length,
    overallCoveragePct,
    domainSummaries,
    topicResults,
    coveredList,
    needsReviewList,
    gapList,
  };
}
