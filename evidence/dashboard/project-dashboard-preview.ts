import { isSafeArtifactIdentifier } from '../capture/artifact-file';
import {
  ingestExecutionEvidence, MAX_INGESTION_BYTES, MAX_INGESTION_EXECUTIONS,
  readSelectedExecutionInputs, type IngestionError,
} from '../ingestion/ingest-evidence';
import type { HistoryFailure } from '../publication/publication-history';
import { projectCombinedPublicationHistory } from '../publication/project-combined-history';
import {
  combinedAggregationInputs, publicationIdentities, readCombinedPublicationHistory,
} from '../publication/regression-publication-history';
import type { FullRegressionAssessment } from '../regression/types';
import { reconcileFullRegression } from '../regression/validate-regression';
import { readSelectedCoordinatedCapture } from '../regression/verify-regression-capture';
import { buildTrendIndex } from '../trends/build-trend-index';
import type { ExecutionDashboard } from './build-dashboard';
import { buildTrendDashboard } from './build-trend-dashboard';

export type DashboardPreviewResult =
  | { valid: true; dashboard: ExecutionDashboard }
  | { valid: false; error: IngestionError | HistoryFailure };

function failure(code: HistoryFailure['code'], executionId?: string): DashboardPreviewResult {
  return { valid: false, error: { valid: false, code, ...(executionId === undefined ? {} : { executionId }) } };
}

type OverlaySelection = { executions: string[]; regressions: string[] };

function parseOverlay(args: readonly string[]): OverlaySelection | undefined {
  if (!args.length || args.length % 2 !== 0 || args.length / 2 > MAX_INGESTION_EXECUTIONS) return undefined;
  const selection: OverlaySelection = { executions: [], regressions: [] };
  const ids = new Set<string>();
  for (let index = 0; index < args.length; index += 2) {
    const [flag, id] = [args[index], args[index + 1]];
    if (!isSafeArtifactIdentifier(id) || ids.has(id)) return undefined;
    if (flag === '--execution') selection.executions.push(id);
    else if (flag === '--regression') selection.regressions.push(id);
    else return undefined;
    ids.add(id);
  }
  return selection;
}

/** Explicit local captures supplement validated admitted history in memory only.
 * They never acquire publication authority or enter either persistent archive.
 * Reserve manifest and component identities even for absent components. */
function projectHistoryOverlay(
  outputDirectory: string, historyRoot: string, repositoryId: string,
  selection: OverlaySelection, generatedAt: string,
): DashboardPreviewResult {
  const history = readCombinedPublicationHistory(historyRoot, repositoryId);
  if (!history.valid) return { valid: false, error: history };
  const time = Date.parse(generatedAt);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== generatedAt) return failure('INVALID_RECORD');

  const inputs = combinedAggregationInputs(history);
  const assessments: FullRegressionAssessment[] = [];
  for (const record of history.regressions) {
    const result = reconcileFullRegression(record.manifest, Object.values(record.components)
      .filter(evidence => evidence !== null)
      .map(evidence => ({ evidence, referenceInventory: record.manifest.plan.inventory })));
    if (!result.valid) return failure('INVALID_RECORD', record.manifest.plan.regressionId);
    assessments.push(result.value);
  }

  const reserved = new Set([...history.records, ...history.regressions].flatMap(publicationIdentities));
  function reserve(ids: string[]): boolean {
    if (ids.some(id => reserved.has(id))) return false;
    ids.forEach(id => reserved.add(id));
    return true;
  }
  let bytes = 0;
  for (const id of selection.executions) {
    if (!reserve([id])) return failure('EXECUTION_CONFLICT', id);
  }
  if (selection.executions.length) {
    const selected = readSelectedExecutionInputs(outputDirectory, selection.executions, { mode: 'local-preview' });
    if (!selected.valid) return selected;
    bytes += selected.bytes;
    inputs.push(...selected.inputs);
  }
  for (const id of selection.regressions) {
    if (reserved.has(id)) return failure('EXECUTION_CONFLICT', id);
    let assessment: FullRegressionAssessment;
    try {
      assessment = readSelectedCoordinatedCapture(outputDirectory, id);
    } catch {
      return failure('ARTIFACT_REJECTED', id);
    }
    const { plan } = assessment.manifest;
    if (plan.provenance.origin !== 'local') return failure('INVALID_RECORD', id);
    if (!reserve([id, plan.components.playwright.executionId, plan.components.k6.executionId])) {
      return failure('EXECUTION_CONFLICT', id);
    }
    // Each original file is already bounded by the coordinated reader. Bound
    // retained private inputs across selections too, before building the index.
    bytes += Buffer.byteLength(JSON.stringify(assessment));
    if (bytes > MAX_INGESTION_BYTES) return { valid: false, error: { code: 'BATCH_TOO_LARGE' } };
    assessments.push(assessment);
    inputs.push(...assessment.components.flatMap(({ evidence }) =>
      evidence === null ? [] : [{ evidence, inventory: plan.inventory }]));
  }
  const aggregated = buildTrendIndex(inputs);
  if (!aggregated.valid) return failure('AGGREGATION_REJECTED');
  const independentIds = new Set(selection.executions);
  for (const execution of aggregated.aggregation.executions) {
    if (independentIds.has(execution.executionId) &&
        (execution.provenance.origin !== 'local' || execution.regressionId !== undefined)) {
      // Coordinated components must be selected by manifest, not individually.
      return failure('INVALID_RECORD', execution.executionId);
    }
  }
  try {
    return { valid: true, dashboard: buildTrendDashboard(aggregated, generatedAt, 'local-preview', assessments) };
  } catch {
    return failure('AGGREGATION_REJECTED');
  }
}

/** Explicit capture selection or a separately specified, validated publication
 * history checkout, optionally supplemented with explicit local captures.
 * All paths are read-only and labelled unpublished preview. */
export function projectDashboardPreview(
  outputDirectory: string,
  args: readonly string[],
  generatedAt: string,
): DashboardPreviewResult {
  if (args[0] === '--history') {
    if (args.length < 3 || !args[1] || /^[1-9]\d*$/.exec(args[2])?.[0] !== args[2]) {
      return { valid: false, error: { code: 'INVALID_SELECTION' } };
    }
    if (args.length > 3) {
      const selection = parseOverlay(args.slice(3));
      if (!selection) return { valid: false, error: { code: 'INVALID_SELECTION' } };
      return projectHistoryOverlay(outputDirectory, args[1], args[2], selection, generatedAt);
    }
    const projected = projectCombinedPublicationHistory(args[1], args[2], generatedAt);
    if (!projected.valid) return { valid: false, error: projected };
    return { valid: true, dashboard: { ...projected.dashboard, mode: 'local-preview' } };
  }

  const result = ingestExecutionEvidence(outputDirectory, args, { mode: 'local-preview' });
  if (!result.valid) return { valid: false, error: result.error };
  return { valid: true, dashboard: buildTrendDashboard(result, generatedAt) };
}
