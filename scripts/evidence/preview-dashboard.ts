import { cpSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { writeExclusiveJson } from '../../evidence/capture/artifact-file';
import { projectDashboardPreview } from '../../evidence/dashboard/project-dashboard-preview';

function run(): void {
  const root = process.cwd();
  const outputDirectory = resolve(root, 'evidence-results');
  const result = projectDashboardPreview(outputDirectory, process.argv.slice(2), new Date().toISOString());

  if (!result.valid) {
    console.error('[Dashboard Preview] Rejected selected evidence.');
    console.error(JSON.stringify(result.error, null, 2));
    process.exitCode = 1;
    return;
  }

  const docs = resolve(root, 'docs');
  if (!lstatSync(docs).isDirectory()) throw new Error('Expected a real docs directory');

  // Build a separate, private site snapshot outside the published docs tree.
  const previews = join(outputDirectory, 'dashboard-previews');
  mkdirSync(previews, { recursive: true, mode: 0o700 });
  if (!lstatSync(previews).isDirectory()) throw new Error('Unsafe preview directory');
  const destination = mkdtempSync(join(previews, 'preview-'));

  try {
    const evidenceDirectory = join(docs, 'execution-evidence');
    cpSync(docs, destination, {
      recursive: true,
      filter: source => source !== evidenceDirectory,
    });
    writeExclusiveJson(join(destination, 'execution-evidence'), 'dashboard', result.dashboard);
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }

  console.log(`[Dashboard Preview] Saved: ${destination}`);
  const executionIds = new Set(result.dashboard.capabilities.flatMap(capability =>
    capability.groups.flatMap(group => group.executions.map(execution => execution.executionId))));
  console.log(`[Dashboard Preview] ${executionIds.size} execution(s); private local preview only.`);
  console.log(`python3 -m http.server 8766 --bind 127.0.0.1 --directory "${destination}"`);
}

try {
  run();
} catch {
  console.error('[Dashboard Preview] Unable to create preview.');
  process.exitCode = 1;
}
