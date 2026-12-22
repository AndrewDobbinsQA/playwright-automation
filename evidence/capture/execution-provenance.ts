import type { ExecutionProvenance, RepositoryRevision } from '../types/provenance';

function requiredEnvironmentValue(
  environment: NodeJS.ProcessEnv,
  name: string,
): string {
  const value = environment[name];

  if (value === undefined || !value.trim()) {
    throw new Error(`Missing GitHub Actions execution metadata: ${name}`);
  }

  return value;
}

/**
 * Constructs provenance from captured checkout revisions and an allowlisted
 * set of GitHub Actions metadata. Other environment values are never copied.
 */
export function createExecutionProvenance(
  framework: RepositoryRevision,
  application: RepositoryRevision,
  environment: NodeJS.ProcessEnv = process.env,
): ExecutionProvenance {
  const revisions = {
    framework: { ...framework },
    application: { ...application },
  };

  if (
    environment.GITHUB_ACTIONS !== undefined &&
    environment.GITHUB_ACTIONS !== 'false' &&
    environment.GITHUB_ACTIONS !== 'true'
  ) {
    throw new Error('Invalid GitHub Actions origin flag');
  }

  if (environment.GITHUB_ACTIONS !== 'true') {
    return { origin: 'local', ...revisions };
  }

  const workflow = requiredEnvironmentValue(environment, 'GITHUB_WORKFLOW');
  const runId = requiredEnvironmentValue(environment, 'GITHUB_RUN_ID');
  const attempt = requiredEnvironmentValue(environment, 'GITHUB_RUN_ATTEMPT');
  const ref = requiredEnvironmentValue(environment, 'GITHUB_REF');
  const eventName = requiredEnvironmentValue(environment, 'GITHUB_EVENT_NAME');

  if (/^[1-9][0-9]*$/.exec(runId)?.[0] !== runId) {
    throw new Error('Invalid GitHub Actions run ID');
  }

  const runAttempt = Number(attempt);

  if (/^[1-9][0-9]*$/.exec(attempt)?.[0] !== attempt || !Number.isSafeInteger(runAttempt)) {
    throw new Error('Invalid GitHub Actions run attempt');
  }

  return {
    origin: 'github-actions',
    ...revisions,
    workflow,
    runId,
    runAttempt,
    ref,
    eventName,
  };
}
