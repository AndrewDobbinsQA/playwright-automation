import { cpSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { writeExclusiveJson } from '../../evidence/capture/artifact-file';
import { buildDashboard } from '../../evidence/dashboard/build-dashboard';
import { ingestExecutionEvidence } from '../../evidence/ingestion/ingest-evidence';

function run(): void {
  const root = process.cwd();
  const outputDirectory = resolve(root, 'evidence-results');
  const result = ingestExecutionEvidence(outputDirectory, process.argv.slice(2), {
    mode: 'local-preview',
  });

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
    const dashboard = buildDashboard(result.aggregation, new Date().toISOString());
    writeExclusiveJson(join(destination, 'execution-evidence'), 'dashboard', dashboard);
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }

  console.log(`[Dashboard Preview] Saved: ${destination}`);
  console.log(`[Dashboard Preview] ${result.aggregation.executions.length} execution(s); private local preview only.`);
  console.log(`python3 -m http.server 8766 --bind 127.0.0.1 --directory "${destination}"`);
}

try {
  run();
} catch {
  console.error('[Dashboard Preview] Unable to create preview.');
  process.exitCode = 1;
}
