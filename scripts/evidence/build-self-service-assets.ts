import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { CONSOLE_ASSET_TYPES } from '../../evidence/self-service/console-router';

export const consoleRoot = resolve(__dirname, '../..');
export const consoleBuild = join(consoleRoot, '.self-service-build');

/** Copy only explicitly permitted private UI assets and existing shared
 * portfolio styles, fonts and branding. Never publish the docs tree or secrets. */
export function buildSelfServiceAssets(): void {
  rmSync(consoleBuild, { recursive: true, force: true });
  mkdirSync(consoleBuild, { recursive: true });
  for (const path of Object.keys(CONSOLE_ASSET_TYPES)) {
    const source = path.startsWith('/assets/') ? join(consoleRoot, 'docs', path) :
      join(consoleRoot, 'self-service/assets', path);
    const destination = join(consoleBuild, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(source, destination);
  }
}

if (require.main === module) {
  buildSelfServiceAssets();
  console.log('Private console assets built in .self-service-build');
}
