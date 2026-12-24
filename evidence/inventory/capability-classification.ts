import type { FunctionalCapabilityId } from '../types/capability-evidence';

export function classifyPlaywrightCapability(
  project: string,
  tags: readonly string[],
): FunctionalCapabilityId {
  const capabilityTags = tags.filter(tag => tag.startsWith('@combined-'));

  switch (project) {
    case 'chromium':
    case 'firefox':
    case 'webkit':
    case 'api':
    case 'database':
      if (capabilityTags.length !== 0) {
        throw new Error(`Combined capability tag on standalone project: ${project}`);
      }
      return project === 'api' ? 'standalone-api'
        : project === 'database' ? 'standalone-database'
        : 'standalone-ui';
    case 'combined-chromium':
    case 'combined-firefox':
    case 'combined-webkit': {
      if (capabilityTags.length !== 1) {
        throw new Error(`Expected exactly one combined capability tag: ${project}`);
      }
      switch (capabilityTags[0]) {
        case '@combined-ui-api': return 'combined-ui-api';
        case '@combined-ui-api-database': return 'combined-ui-api-database';
        default: throw new Error(`Unsupported combined capability tag: ${capabilityTags[0]}`);
      }
    }
    default:
      throw new Error(`Unsupported Playwright project: ${project}`);
  }
}
