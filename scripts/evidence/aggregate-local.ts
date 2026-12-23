import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { resolve, join } from 'node:path';

import { writeExclusiveJson } from '../../evidence/capture/artifact-file';
import { ingestExecutionEvidence } from '../../evidence/ingestion/ingest-evidence';

function run(): void {
  const outputDirectory = resolve(process.cwd(), 'evidence-results');
  const result = ingestExecutionEvidence(outputDirectory, process.argv.slice(2), {
    mode: 'local-preview',
  });

  if (!result.valid) {
    console.error('[Execution Aggregation] Rejected selected evidence.');
    console.error(JSON.stringify(result.error, null, 2));
    process.exitCode = 1;
    return;
  }

  const aggregateDirectory = join(outputDirectory, 'aggregates');
  const directory = lstatSync(aggregateDirectory, { throwIfNoEntry: false });
  if (directory && !directory.isDirectory()) throw new Error('Unsafe aggregate directory');

  const file = writeExclusiveJson(aggregateDirectory, randomUUID(), {
    aggregateVersion: 1,
    mode: result.mode,
    generatedAt: new Date().toISOString(),
    ...result.aggregation,
  });

  console.log(`[Execution Aggregation] Saved local preview: ${file}`);
  console.log(`[Execution Aggregation] ${result.aggregation.executions.length} execution(s), ${result.aggregation.capabilities.length} capability(s).`);
  console.log('[Execution Aggregation] Local preview only; not publication-authorised.');
}

try {
  run();
} catch {
  console.error('[Execution Aggregation] Unable to generate local preview.');
  process.exitCode = 1;
}
