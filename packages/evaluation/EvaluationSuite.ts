export interface EvaluationVersionSet {
  agent: string;
  skill: string;
  model: string;
}

export interface ClaimFixture {
  text: string;
  evidenceIds: readonly string[];
}

export interface ShotFixture {
  sceneId: string;
  text?: string;
}

export interface SubtitleFixture {
  start: number;
  end: number;
  text: string;
}

export interface RenderFixture {
  propsReady: boolean;
  audioReady: boolean;
  outputBytes: number;
  expectedDuration?: number;
  actualDuration?: number;
}

export interface EvaluationInput {
  fixtureId: string;
  versions: EvaluationVersionSet;
  claims: readonly ClaimFixture[];
  sourceText: string;
  scriptText: string;
  shots: readonly ShotFixture[];
  subtitles: readonly SubtitleFixture[];
  audioDuration?: number;
  render: RenderFixture;
}

export interface EvaluationScores {
  evidenceCoverage: number;
  originality: number;
  scriptReadability: number;
  shotDiversity: number;
  subtitleAlignment: number;
  renderReadiness: number;
  overall: number;
}

export interface EvaluationResult {
  fixtureId: string;
  versions: EvaluationVersionSet;
  scores: EvaluationScores;
  failures: string[];
}

function clamp(value: number) {
  return Math.max(0, Math.min(100, Math.round(value * 100) / 100));
}

function bigrams(value: string) {
  const normalized = value.toLowerCase().replace(/\s+/gu, "").replace(/[^\p{L}\p{N}]/gu, "");
  return new Set(Array.from({ length: Math.max(0, normalized.length - 1) }, (_, index) => normalized.slice(index, index + 2)));
}

function originality(sourceText: string, scriptText: string) {
  const source = bigrams(sourceText);
  const script = bigrams(scriptText);
  if (!script.size || !source.size) return script.size ? 100 : 0;
  const overlap = [...script].filter((item) => source.has(item)).length / script.size;
  return clamp((1 - overlap) * 100);
}

function readability(scriptText: string) {
  const sentences = scriptText.split(/[。！？!?\n]+/u).map((item) => item.trim()).filter(Boolean);
  if (!sentences.length) return 0;
  const average = sentences.reduce((total, sentence) => total + sentence.length, 0) / sentences.length;
  if (average >= 8 && average <= 28) return 100;
  return clamp(100 - Math.abs(average < 8 ? 8 - average : average - 28) * 4);
}

function alignmentScore(subtitles: readonly SubtitleFixture[], audioDuration?: number) {
  if (!subtitles.length) return 0;
  let violations = 0;
  subtitles.forEach((segment, index) => {
    if (!segment.text.trim() || segment.start < 0 || segment.end <= segment.start || segment.text.length > 32) violations += 1;
    if (index > 0 && segment.start < subtitles[index - 1].end) violations += 1;
  });
  if (audioDuration !== undefined) {
    const delta = Math.abs(subtitles[subtitles.length - 1].end - audioDuration);
    if (delta > Math.max(1, audioDuration * 0.03)) violations += 1;
  }
  return clamp(100 - (violations / (subtitles.length + 1)) * 100);
}

function renderReadiness(render: RenderFixture) {
  const checks = [render.propsReady, render.audioReady, render.outputBytes > 0];
  if (render.expectedDuration !== undefined && render.actualDuration !== undefined) {
    checks.push(Math.abs(render.expectedDuration - render.actualDuration) <= Math.max(1, render.expectedDuration * 0.03));
  }
  return clamp((checks.filter(Boolean).length / checks.length) * 100);
}

export function evaluateProject(input: EvaluationInput): EvaluationResult {
  const evidenceCoverage = input.claims.length
    ? clamp((input.claims.filter((claim) => claim.evidenceIds.length > 0).length / input.claims.length) * 100)
    : 0;
  const uniqueScenes = new Set(input.shots.map((shot) => shot.sceneId)).size;
  const shotDiversity = input.shots.length ? clamp((uniqueScenes / input.shots.length) * 100) : 0;
  const scores: Omit<EvaluationScores, "overall"> = {
    evidenceCoverage,
    originality: originality(input.sourceText, input.scriptText),
    scriptReadability: readability(input.scriptText),
    shotDiversity,
    subtitleAlignment: alignmentScore(input.subtitles, input.audioDuration),
    renderReadiness: renderReadiness(input.render)
  };
  const overall = clamp(Object.values(scores).reduce((total, score) => total + score, 0) / Object.keys(scores).length);
  const failures = Object.entries(scores).filter(([, score]) => score < 70).map(([name]) => name);
  return { fixtureId: input.fixtureId, versions: input.versions, scores: { ...scores, overall }, failures };
}

export function compareEvaluations(baseline: EvaluationResult, candidate: EvaluationResult) {
  if (baseline.fixtureId !== candidate.fixtureId) throw new Error("Evaluation fixtures must match");
  const metrics = Object.keys(baseline.scores) as Array<keyof EvaluationScores>;
  return {
    fixtureId: baseline.fixtureId,
    baseline: baseline.versions,
    candidate: candidate.versions,
    deltas: Object.fromEntries(metrics.map((metric) => [metric, Math.round((candidate.scores[metric] - baseline.scores[metric]) * 100) / 100])) as Record<keyof EvaluationScores, number>,
    regressed: metrics.filter((metric) => candidate.scores[metric] < baseline.scores[metric] - 2)
  };
}
