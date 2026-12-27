import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { isSafeArtifactIdentifier } from '../../evidence/capture/artifact-file';
import { isRealDirectory } from '../../evidence/ingestion/read-artifact';
import { generateExpectedInventory } from '../../evidence/inventory/generate-inventory';
import { prepareHistoryRecord } from '../../evidence/publication/publication-history';
import {
  appendIndependentToCombinedHistory, appendRegressionPublicationHistory, prepareRegressionHistoryRecord,
} from '../../evidence/publication/regression-publication-history';

function run(): void {
  const [approval, executionId, historyCheckout, repositoryId, sourceDirectory = 'evidence-results', ...extra] = process.argv.slice(2);
  if ((approval !== '--approve' && approval !== '--approve-regression') || !executionId || !isSafeArtifactIdentifier(executionId) ||
      !historyCheckout || !repositoryId || !/^[1-9][0-9]*$/.test(repositoryId) || extra.length) {
    throw new Error('Usage: approve-local-publication.ts (--approve EXECUTION_ID | --approve-regression REGRESSION_ID) HISTORY_CHECKOUT REPOSITORY_ID [EVIDENCE_DIRECTORY]');
  }
  const root = realpathSync(historyCheckout);
  const git = (args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 60_000 }).trim();
  if (realpathSync(git(['rev-parse', '--show-toplevel'])) !== root ||
      git(['branch', '--show-current']) !== 'execution-evidence') {
    throw new Error('Expected a dedicated execution-evidence history checkout');
  }
  const records = join(root, 'records');
  if (!isRealDirectory(records)) throw new Error('Expected an existing history records directory');

  const reference = generateExpectedInventory(process.cwd());
  if (reference.framework.workingTreeState !== 'clean') throw new Error('Use the clean framework revision that captured this execution');
  const prepare = approval === '--approve-regression' ? prepareRegressionHistoryRecord : prepareHistoryRecord;
  const prepared = prepare(resolve(sourceDirectory), executionId, reference,
    { kind: 'local', explicitlyApproved: true }, repositoryId, new Date().toISOString());
  if (!prepared.valid) throw new Error(`Local publication rejected: ${prepared.code}`);
  // No local approval can authorise CI artifacts, including downloaded PR evidence.
  const appended = 'manifest' in prepared.record
    ? appendRegressionPublicationHistory(root, prepared.record, repositoryId)
    : appendIndependentToCombinedHistory(root, prepared.record, repositoryId);
  if (!appended.valid) throw new Error(`History append rejected: ${appended.code}`);
  console.log(`[Local Publication] ${appended.status}: ${executionId}`);
  console.log('[Local Publication] Staged in the separate local history checkout only. Review the record, commit and push explicitly, then dispatch Deploy GitHub Pages from main.');
}

try { run(); } catch (error) {
  console.error(error instanceof Error && !('status' in error) ? error.message : 'Local publication failed');
  process.exitCode = 1;
}
