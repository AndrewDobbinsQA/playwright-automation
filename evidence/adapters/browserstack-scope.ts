import {
  BROWSERSTACK_PROJECTS,
  BROWSERSTACK_SCENARIOS,
  type BrowserStackScope,
} from '../types/scope';

export function parseBrowserStackScope(input?: string): BrowserStackScope {
  if (input === undefined) throw new Error('BrowserStack evidence requires an explicit targeted scope');
  const parsed: unknown = JSON.parse(input);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Invalid BrowserStack evidence scope');
  }
  const value = parsed as Record<string, unknown>;

  if (value.source !== 'browserstack' || value.mode !== 'targeted' ||
      Object.keys(value).some(key => !['source', 'mode', 'project', 'scenario'].includes(key))) {
    throw new Error('Invalid BrowserStack evidence scope');
  }

  const project = BROWSERSTACK_PROJECTS.find(item => item === value.project);
  const scenario = BROWSERSTACK_SCENARIOS.find(item => item === value.scenario);
  if (!project || !scenario) throw new Error('Unsupported BrowserStack project or scenario');

  return { source: 'browserstack', mode: 'targeted', project, scenario };
}
