import type { CandidateSource, ProjectRequest } from "@hot-explainer/shared";

export interface SourceSearchInput {
  request: ProjectRequest;
  maxCandidates: number;
}

export interface SourceSearchProvider {
  readonly id: string;
  readonly label: string;
  isConfigured(): boolean;
  search(input: SourceSearchInput): Promise<CandidateSource[]>;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptResult {
  source_id: string;
  platform: string;
  language: string;
  segments: TranscriptSegment[];
  summary: string;
  important_quotes: string[];
  provider: string;
  unavailable_reason?: string;
}
