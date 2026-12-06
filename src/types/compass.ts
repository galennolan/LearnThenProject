export type MappingSource = 'auto' | 'manual';
export type ValidationStatus = 'pending' | 'confirmed' | 'rejected';

export interface KnowledgeTopic {
  id: string;
  user_id?: string;
  slug: string;
  name: string;
  parent_topic_id: string | null;
  parent_slug?: string | null;
  is_leaf: boolean;
  description: string;
  learning_outcome: string;
  target_weight: number;
  is_active: boolean;
  sort_order: number;
}

export interface KnowledgeKeyword {
  id?: string;
  topic_id: string;
  term: string;
  term_type: 'keyword' | 'synonym';
  weight: number;
}

export interface KnowledgeTopicWithTerms extends KnowledgeTopic {
  keywords: string[];
  synonyms: string[];
  target_posts: number;
  min_similarity_threshold: number;
}

export interface PostTopicMatch {
  id?: string;
  user_id?: string;
  post_id: string;
  topic_id: string;
  run_id?: string | null;
  similarity_score: number;
  matched_terms: string[];
  caption_hash: string;
  algorithm_version: string;
  mapping_source: MappingSource;
  validation_status: ValidationStatus;
  analyzed_at: string;
}

export interface CoverageAnalysisRun {
  id: string;
  user_id?: string;
  algorithm_version: string;
  account_filter: string | null;
  date_from: string | null;
  date_to: string | null;
  total_posts_analyzed: number;
  total_target_topics: number;
  covered_topics: number;
  needs_review_topics: number;
  gap_topics: number;
  overall_coverage_pct: number;
  created_at: string;
}

export type TopicCoverageStatus = 'covered' | 'needs_review' | 'gap';

export interface TopicCoverageResult {
  topic: KnowledgeTopicWithTerms;
  domainName: string;
  status: TopicCoverageStatus;
  confirmedCount: number;
  pendingCount: number;
  rejectedCount: number;
  bestScore: number;
  matchedPostIds: string[];
}

export interface DomainCoverageSummary {
  domainSlug: string;
  domainName: string;
  totalTopics: number;
  coveredCount: number;
  needsReviewCount: number;
  gapCount: number;
  coveragePct: number;
}
