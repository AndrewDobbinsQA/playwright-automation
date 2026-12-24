import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import { expect, test } from '@playwright/test';

const helper = resolve(__dirname, '../../../scripts/evidence/unpack-publication-artifact.py');
const pythonFixture = `
import json,sys,zipfile,stat
with zipfile.ZipFile(sys.argv[1], 'w', compression=zipfile.ZIP_DEFLATED) as output:
    for item in json.loads(sys.argv[2]):
        name, kind = item
        if kind == 'symlink':
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = (stat.S_IFLNK | 0o777) << 16
            output.writestr(entry, '/tmp/outside')
        elif kind == 'large':
            output.writestr(name, b'x' * (16 * 1024 * 1024 + 1))
        elif kind == 'directory':
            output.writestr(name, '')
        else:
            output.writestr(name, kind)
`;

test.describe('Bounded standardised CI ZIP extraction', () => {
  let root: string;
  let archive: string;
  let output: string;

  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'publication-zip-'));
    archive = join(root, 'archive.zip');
    output = join(root, 'pair');
    mkdirSync(output);
  });
  test.afterEach(() => rmSync(root, { recursive: true, force: true }));

  const pair: [string, string][] = [['run-1.json', '{"evidence":true}'], ['inventories/run-1.json', '{"inventory":true}']];

  function zip(entries: [string, string][]) {
    execFileSync('python3', ['-c', pythonFixture, archive, JSON.stringify(entries)], { stdio: 'pipe', timeout: 30_000 });
  }
  function extract() {
    return spawnSync('python3', [helper, archive, output], { encoding: 'utf8', timeout: 30_000 });
  }

  test('accepts an exact pair without trusting ZIP member paths for extraction', () => {
    zip(pair);
    const result = extract();
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('run-1');
    expect(readFileSync(join(output, 'run-1.json'), 'utf8')).toBe(pair[0][1]);
    expect(readFileSync(join(output, 'inventories/run-1.json'), 'utf8')).toBe(pair[1][1]);
  });

  test('accepts the optional inventories directory entry produced by archive tools', () => {
    zip([['inventories/', 'directory'], ...pair]);
    expect(extract().status).toBe(0);
  });

  for (const [name, entries] of [
    ['traversal', [['../outside.json', '{}'], pair[1]]],
    ['absolute path', [['/outside.json', '{}'], pair[1]]],
    ['backslash path', [['inventories\\run-1.json', '{}'], pair[0]]],
    ['mismatched ID', [pair[0], ['inventories/wrong.json', '{}']]],
    ['missing inventory', [pair[0]]],
    ['extra HTML report', [...pair, ['report.html', 'sensitive report']]],
    ['duplicate evidence', [...pair, pair[0]]],
    ['symlink member', [[pair[0][0], 'symlink'], pair[1]]],
    ['oversized uncompressed file', [[pair[0][0], 'large'], pair[1]]],
  ] as [string, [string, string][]][]) {
    test(`rejects ${name} without writing the extracted pair`, () => {
      zip(entries);
      expect(extract().status).toBe(1);
      expect(readdirSync(output)).toEqual([]);
    });
  }
});
