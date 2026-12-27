import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';

import { createExecutionProvenance } from '../../evidence/capture/execution-provenance';
import { captureRepositoryRevision } from '../../evidence/capture/repository-revision';
import { FULL_REGRESSION_WORKFLOW } from '../../evidence/regression/types';
import { verifyCoordinatedCapture } from '../../evidence/regression/verify-regression-capture';

function run(): void {
  if (process.argv.length !== 2 || !process.env.EVIDENCE_APPLICATION_ROOT) {
    throw new Error('Expected the CI application checkout and no positional arguments');
  }
  const root = realpathSync(process.cwd());
  const application = realpathSync(process.env.EVIDENCE_APPLICATION_ROOT);
  if (root === application) throw new Error('Framework and application must be separate repository roots');
  const provenance = createExecutionProvenance(
    captureRepositoryRevision(root), captureRepositoryRevision(application), process.env,
  );
  if (provenance.origin !== 'github-actions' || provenance.workflow !== FULL_REGRESSION_WORKFLOW ||
      provenance.eventName !== 'workflow_dispatch' || provenance.framework.commitSha !== process.env.GITHUB_SHA) {
    throw new Error('Expected the dedicated CI workflow and its independently observed framework revision');
  }
  const assessment = verifyCoordinatedCapture(resolve(root, 'evidence-results'), provenance);
  console.log('[Full Regression] Validated coordinated capture: ' + assessment.manifest.plan.regressionId);
  console.log('[Full Regression] ' + assessment.manifest.executionStatus + ' / ' + assessment.completeness);
  for (const { source, coverage } of assessment.components) {
    console.log('[Full Regression] ' + source + ': ' + coverage.complete + ' complete, ' +
      coverage.partial + ' partial, ' + coverage.missing + ' missing of ' + coverage.expected);
  }
}

// This step is independent of the native suite's exit status. Valid failed
// assessments can be retained; invalid artifacts cannot be uploaded as evidence.
try {
  run();
} catch (error) {
  console.error('[Full Regression] CI capture validation failed: ' +
    (error instanceof Error ? error.message : 'Unknown error'));
  process.exitCode = 1;
}
