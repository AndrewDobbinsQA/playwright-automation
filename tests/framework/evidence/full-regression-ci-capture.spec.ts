import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { writeExclusiveJson } from '../../../evidence/capture/artifact-file';
import { writeAssociatedExecutionEvidence } from '../../../evidence/capture/inventory-association';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { verifyCoordinatedCapture } from '../../../evidence/regression/verify-regression-capture';
import { createFullRegressionManifest } from '../../../evidence/regression/validate-regression';
import { ciProvenance, FINISH, fixture } from './fixtures/full-regression';

let directory: string;
test.beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'full-regression-ci-')); });
test.afterEach(() => rmSync(directory, { recursive: true, force: true }));

function setup(
  components: ('playwright' | 'k6')[] = ['playwright', 'k6'],
  prepare?: (data: ReturnType<typeof fixture>) => void,
) {
  const data = fixture(ciProvenance());
  prepare?.(data);
  const manifest = createFullRegressionManifest(data.plan, components.length === 2 ? 'completed' : 'interrupted', FINISH);
  const manifestFile = writeExclusiveJson(join(directory, 'regressions'), data.plan.regressionId, manifest);
  const planFile = writeExclusiveJson(join(directory, 'regressions', 'plans'), data.plan.regressionId, data.plan);
  const save = (source: 'playwright' | 'k6') => {
    const evidence = source === 'playwright' ? data.playwright : data.performance;
    expect(writeExecutionEvidence(evidence, data.plan.inventory, directory).written).toBe(true);
  };
  for (const source of components) save(source);
  return { ...data, manifest, manifestFile, planFile, save,
    verify: () => verifyCoordinatedCapture(directory, data.plan.provenance) };
}

test.describe('Isolated coordinated CI artifact validation', () => {
  test('validates one terminal manifest and both independently associated full components', () => {
    const data = setup();
    const assessment = data.verify();
    expect(assessment.manifest).toEqual(data.manifest);
    expect(assessment.completeness).toBe('complete');
    expect(assessment.components.map(component => component.executionId)).toEqual([
      data.plan.components.playwright.executionId, data.plan.components.k6.executionId,
    ]);
  });

  test('retains genuinely failed complete evidence without converting its outcomes to passes', () => {
    const data = setup(['playwright', 'k6'], data => {
      data.playwright.capabilities[0].results[0].outcome = 'failed';
      data.playwright.capabilities[0].results[0].attempts[0].status = 'failed';
    });
    const result = data.verify();
    expect(result.manifest.executionStatus).toBe('completed');
    expect(result.completeness).toBe('complete');
    expect(result.components[0].evidence?.capabilities[0].results[0].outcome).toBe('failed');
  });

  for (const components of [['playwright'], ['k6'], []] as ('playwright' | 'k6')[][]) {
    test('preserves genuine missing coverage for ' + (components.join(', ') || 'neither component'), () => {
      const data = setup(components);
      const result = data.verify();
      expect(result.completeness).toBe(components.length ? 'partial' : 'missing');
      expect(result.components.filter(component => component.evidence !== null).map(component => component.source)).toEqual(components);
    });
  }

  test('rejects captures without a terminal manifest', () => {
    const data = setup();
    rmSync(data.manifestFile);
    expect(data.verify).toThrow('exactly one terminal');
  });

  test('rejects multiple possible manifests instead of using the latest', () => {
    const data = setup();
    writeExclusiveJson(join(directory, 'regressions'), 'extra', data.manifest);
    expect(data.verify).toThrow('exactly one terminal');
  });

  test('rejects a manifest stored under another identity', () => {
    const data = setup();
    renameSync(data.manifestFile, join(directory, 'regressions', 'other.json'));
    expect(data.verify).toThrow('filename differs');
  });

  test('rejects a missing original reservation', () => {
    const data = setup();
    rmSync(data.planFile);
    expect(data.verify).toThrow('directory contents');
  });

  test('rejects a differing original reservation even with identical component identities', () => {
    const data = setup();
    writeFileSync(data.planFile, JSON.stringify({ ...data.plan, startedAt: '2026-12-27T09:59:59.000Z' }));
    expect(data.verify).toThrow('original reservation');
  });

  test('rejects mismatched independently observed CI attempt', () => {
    const data = setup();
    const observed = ciProvenance();
    if (observed.origin !== 'github-actions') throw new Error('Expected CI fixture');
    observed.runAttempt++;
    expect(() => verifyCoordinatedCapture(directory, observed)).toThrow('provenance differs');
  });

  test('rejects mismatched independently observed framework state', () => {
    setup();
    const observed = ciProvenance();
    observed.framework = { commitSha: 'a'.repeat(40), workingTreeState: 'dirty' };
    expect(() => verifyCoordinatedCapture(directory, observed)).toThrow('provenance differs');
  });

  test('rejects unrelated evidence and inventory pairs from the same capture directory', () => {
    const data = setup();
    const unrelated = fixture(ciProvenance());
    expect(writeExecutionEvidence(unrelated.playwright, unrelated.plan.inventory, directory).written).toBe(true);
    expect(data.verify).toThrow('inventory companion contents');
  });

  test('rejects extra evidence documents even without a companion', () => {
    const data = setup();
    writeExclusiveJson(directory, 'extra', data.playwright);
    expect(data.verify).toThrow('directory contents');
  });

  test('rejects orphan reserved inventory companions', () => {
    const data = setup();
    rmSync(join(directory, data.plan.components.playwright.executionId + '.json'));
    expect(data.verify).toThrow('artifact pair');
  });

  test('rejects tampered reserved evidence bytes', () => {
    const data = setup();
    writeFileSync(join(directory, data.plan.components.playwright.executionId + '.json'), JSON.stringify({ executionId: data.plan.components.playwright.executionId }));
    expect(data.verify).toThrow('DIGEST_MISMATCH');
  });

  test('rejects internally associated evidence with a conflicting regression identity', () => {
    const data = setup(['k6']);
    data.playwright.regressionId = fixture().plan.regressionId;
    writeAssociatedExecutionEvidence(data.playwright, data.plan.inventory, directory);
    expect(data.verify).toThrow('reserved regression and component identities');
  });

  for (const path of ['inventories', 'regressions', 'regressions/plans']) {
    test('rejects a symlinked ' + path + ' directory', () => {
      const data = setup();
      const original = join(directory, path);
      const relocated = join(directory, 'relocated');
      renameSync(original, relocated);
      symlinkSync(relocated, original, 'dir');
      expect(data.verify).toThrow('real capture directory');
    });
  }

  test('rejects symlinked plan files', () => {
    const data = setup();
    const other = join(directory, 'original-plan.json');
    renameSync(data.planFile, other);
    symlinkSync(other, data.planFile);
    expect(data.verify).toThrow('UNSAFE_ARTIFACT');
  });

  test('rejects malformed UTF-8 input', () => {
    const data = setup();
    writeFileSync(data.manifestFile, Buffer.from([0xff]));
    expect(data.verify).toThrow('Invalid UTF-8 JSON');
  });

  test('rejects unexpected directories rather than uploading an arbitrary tree', () => {
    const data = setup();
    mkdirSync(join(directory, 'unrelated'));
    expect(data.verify).toThrow('directory contents');
  });
});
