import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { expect, test } from '@playwright/test';

const overridePath = '.github/compose/toolshop-full-regression.yml';
const override = readFileSync(overridePath, 'utf8');
const workflow = readFileSync('.github/workflows/full-regression.yml', 'utf8');

test('only the coordinated regression uses the source-preserving Toolshop frontend command', () => {
  expect(override).toContain('services:\n  angular-ui:\n    command:\n      - bash\n      - -c\n');
  expect(override).toContain('npm ci --force && exec ./node_modules/.bin/ng serve --host 0.0.0.0 --port 4200');
  expect(override).not.toContain('set-version.js');
  expect(override).not.toContain('npm install');
  const startup = workflow.split('      - name: Start Toolshop frontend and web server')[1]?.split('      - name: ')[0];
  expect(startup).toContain('working-directory: toolshop');
  expect(startup).toContain('docker compose -f docker-compose.yml -f docker-compose.override.yml');
  expect(startup).toContain('-f "$GITHUB_WORKSPACE/' + overridePath + '"');
  expect(startup).toContain('up -d --build phpmyadmin web angular-ui');
  for (const name of ['playwright', 'targeted-functional', 'browserstack', 'performance']) {
    expect(readFileSync('.github/workflows/' + name + '.yml', 'utf8')).not.toContain(overridePath);
  }
});

for (const installFails of [false, true]) {
  test('frontend startup ' + (installFails ? 'stops on lockfile install failure' : 'serves using the installed project CLI'), () => {
    const directory = mkdtempSync(join(tmpdir(), 'toolshop-startup-'));
    try {
      const bin = join(directory, 'bin');
      const localBin = join(directory, 'node_modules', '.bin');
      mkdirSync(bin);
      mkdirSync(localBin, { recursive: true });
      const log = join(directory, 'commands');
      writeFileSync(join(bin, 'npm'), '#!/bin/sh\nprintf "npm %s\\n" "$*" >> "$COMMAND_LOG"\nexit ' + (installFails ? 1 : 0) + '\n', { mode: 0o755 });
      writeFileSync(join(localBin, 'ng'), '#!/bin/sh\nprintf "ng %s\\n" "$*" >> "$COMMAND_LOG"\n', { mode: 0o755 });
      const command = /^      - (npm ci[^\n]+)$/m.exec(override)?.[1];
      expect(command).toBeDefined();
      const result = spawnSync('bash', ['-c', command!], {
        cwd: directory,
        env: { ...process.env, PATH: bin + delimiter + process.env.PATH, COMMAND_LOG: log },
        encoding: 'utf8',
      });
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(installFails ? 1 : 0);
      expect(readFileSync(log, 'utf8').trim().split('\n')).toEqual(installFails
        ? ['npm ci --force']
        : ['npm ci --force', 'ng serve --host 0.0.0.0 --port 4200']);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}

test('records actual Toolshop status before and after the captured regression without hiding changes', () => {
  const before = workflow.indexOf('      - name: Record execution environment');
  const run = workflow.indexOf('      - name: Run coordinated full regression');
  const after = workflow.indexOf('      - name: Record Toolshop state after regression');
  const validation = workflow.indexOf('      - name: Validate coordinated execution evidence');
  expect(before).toBeGreaterThanOrEqual(0);
  expect(run).toBeGreaterThan(before);
  expect(after).toBeGreaterThan(run);
  expect(validation).toBeGreaterThan(after);
  for (const section of [workflow.slice(before, run), workflow.slice(after, validation)]) {
    expect(section).toContain('git -C toolshop rev-parse HEAD');
    expect(section).toContain('git -C toolshop status --porcelain=v1 --untracked-files=all');
    expect(section).toContain('if [[ -z "$toolshop_changes" ]]');
    expect(section).toContain('Toolshop working tree: clean');
    expect(section).toContain('Toolshop working tree: dirty');
    expect(section).toContain('printf \'%s\\n\' "$toolshop_changes"');
  }
  expect(workflow.slice(after, validation)).toContain('tee -a performance-results/environment.txt');
  expect(workflow).not.toMatch(/git .*?(?:update-index|assume-unchanged|skip-worktree|reset --hard)/);
});
