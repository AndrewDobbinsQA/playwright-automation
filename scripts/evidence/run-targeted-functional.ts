import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { isSafeArtifactIdentifier } from '../../evidence/capture/artifact-file';
import { generateExpectedInventory } from '../../evidence/inventory/generate-inventory';
import { ingestExecutionEvidence } from '../../evidence/ingestion/ingest-evidence';
import { isRealDirectory } from '../../evidence/ingestion/read-artifact';
import {
  buildTargetedFunctionalPlan, requireTargetedFunctionalContext, selectedBrowsers,
  verifyTargetedCapture, verifyTargetedDiscovery,
} from '../../evidence/self-service/targeted-functional';

const root = process.cwd();
let stage = 'selection validation';

function preflight(plan: ReturnType<typeof buildTargetedFunctionalPlan>): void {
  const stdout = execFileSync(process.execPath, [
    require.resolve('@playwright/test/cli'), ...plan.args,
    '--list', '--reporter=./reporters/targeted-functional-discovery.reporter.ts',
  ], { cwd: root, encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024 });
  verifyTargetedDiscovery(plan, JSON.parse(stdout));
}

function run(): void {
  const [mode, previewSelection, ...extra] = process.argv.slice(2);
  if (mode === '--plan' && previewSelection !== undefined && !extra.length) {
    // Local inspection only: no tests, workflow dispatch or artifacts.
    const browsers = selectedBrowsers(previewSelection);
    stage = 'inventory discovery';
    const inventory = generateExpectedInventory(root);
    const plan = buildTargetedFunctionalPlan(previewSelection, inventory);
    stage = 'list-only scope reconciliation';
    preflight(plan);
    console.log(JSON.stringify({ selection: previewSelection, scope: plan.scope,
      expectedExecutions: plan.expected.length, browsers }, null, 2));
    return;
  }
  if (previewSelection !== undefined || extra.length || !['--prepare', '--run', '--verify'].includes(mode)) {
    throw new Error('Invalid targeted functional command');
  }
  const selection = requireTargetedFunctionalContext(process.env);
  if (mode === '--prepare') {
    if (!process.env.GITHUB_OUTPUT) throw new Error('Missing workflow output path');
    appendFileSync(process.env.GITHUB_OUTPUT, `browsers=${selectedBrowsers(selection).join(' ')}\n`);
    console.log(`[Targeted Functional] Selection: ${selection}`);
    return;
  }

  stage = 'inventory discovery';
  const inventory = generateExpectedInventory(root);
  if (inventory.framework.commitSha !== process.env.GITHUB_SHA ||
      inventory.framework.workingTreeState !== 'clean') throw new Error('Expected clean dispatched revision');
  const plan = buildTargetedFunctionalPlan(selection, inventory);
  if (mode === '--run') {
    stage = 'list-only scope reconciliation';
    preflight(plan);
    console.log(`[Targeted Functional] Verified ${plan.expected.length} selected execution(s).`);
    stage = 'functional execution';
    const child = spawnSync(process.execPath, [
      require.resolve('@playwright/test/cli'), ...plan.args,
    ], { cwd: root, env: { ...process.env, EVIDENCE_SCOPE: JSON.stringify(plan.scope) }, stdio: 'inherit' });
    if (child.error || child.status === null) throw new Error('Targeted functional process did not finish normally');
    process.exitCode = child.status;
    return;
  }

  stage = 'captured evidence validation';
  const directory = resolve(root, 'evidence-results');
  const inventoryDirectory = join(directory, 'inventories');
  if (!isRealDirectory(directory) || !isRealDirectory(inventoryDirectory)) throw new Error('Missing capture pair');
  const evidence = readdirSync(directory).filter(name => name.endsWith('.json'));
  const inventories = readdirSync(inventoryDirectory).filter(name => name.endsWith('.json'));
  if (evidence.length !== 1 || inventories.length !== 1 || evidence[0] !== inventories[0]) {
    throw new Error('Expected exactly one matching execution and inventory pair');
  }
  const id = evidence[0].slice(0, -5);
  if (!isSafeArtifactIdentifier(id)) throw new Error('Invalid captured execution identifier');
  const validated = ingestExecutionEvidence(directory, [id], {
    mode: 'reference-checked', references: new Map([[id, inventory]]),
  });
  if (!validated.valid || validated.aggregation.executions.length !== 1) {
    throw new Error('Targeted functional evidence failed reference validation');
  }
  verifyTargetedCapture(validated.aggregation.executions[0], plan.scope, process.env);
  console.log(`[Targeted Functional] Validated execution evidence: ${id}`);
}

try {
  run();
} catch {
  // Never emit arbitrary subprocess diagnostics, environment or credentials.
  console.error(`[Targeted Functional] Failed during ${stage}.`);
  process.exitCode = 1;
}
