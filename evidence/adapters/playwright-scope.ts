import { PLAYWRIGHT_PROJECTS, type ExecutionScope, type PlaywrightProject } from '../types/scope';

export type PlaywrightScope = Extract<ExecutionScope, { source: 'playwright' }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProject(value: unknown): value is PlaywrightProject {
  return typeof value === 'string' && PLAYWRIGHT_PROJECTS.some(project => project === value);
}

/** The opt-in evidence configuration defaults to a full execution. */
export function parsePlaywrightScope(input?: string): PlaywrightScope {
  if (input === undefined) return { source: 'playwright', mode: 'full' };
  const parsed: unknown = JSON.parse(input);
  if (!isRecord(parsed) || parsed.source !== 'playwright') {
    throw new Error('Expected a Playwright evidence scope');
  }
  if (parsed.mode === 'full') {
    if (Object.keys(parsed).some(key => key !== 'source' && key !== 'mode')) {
      throw new Error('Unexpected full scope property');
    }
    return { source: 'playwright', mode: 'full' };
  }
  if (parsed.mode !== 'targeted' ||
      Object.keys(parsed).some(key => !['source', 'mode', 'projects', 'testIds'].includes(key)) ||
      !Array.isArray(parsed.projects) || !parsed.projects.length ||
      !parsed.projects.every(isProject) ||
      new Set(parsed.projects).size !== parsed.projects.length) {
    throw new Error('Invalid targeted Playwright scope');
  }
  const testIds: unknown = parsed.testIds;
  if (testIds !== undefined &&
      (!Array.isArray(testIds) || !testIds.length ||
        !testIds.every((value: unknown) => typeof value === 'string' && value.trim().length > 0) ||
        new Set(testIds).size !== testIds.length)) {
    throw new Error('Invalid targeted test selection');
  }
  return {
    source: 'playwright',
    mode: 'targeted',
    projects: [...parsed.projects],
    ...(testIds === undefined ? {} : { testIds: [...(testIds as string[])] }),
  };
}
