import { dirname, resolve } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

import { createBrowserStackResults } from '../evidence/adapters/browserstack-results';
import { parseBrowserStackScope } from '../evidence/adapters/browserstack-scope';
import { captureFunctionalAttempt } from '../evidence/adapters/functional-attempt';
import { classifyPlaywrightExecution, createPlaywrightResults } from '../evidence/adapters/playwright-results';
import { parsePlaywrightScope, type PlaywrightScope } from '../evidence/adapters/playwright-scope';
import { beginExecutionCapture, type ExecutionCaptureSession } from '../evidence/capture/execution-context';
import { deriveExecutionCompleteness } from '../evidence/capture/derive-completeness';
import { writeExecutionEvidence } from '../evidence/capture/write-evidence';
import { generateExpectedInventory } from '../evidence/inventory/generate-inventory';
import { extractPlaywrightMetadata } from '../evidence/inventory/playwright-metadata';
import { selectExpectedInventory } from '../evidence/inventory/scope-selection';
import type { BrowserStackInventoryEntry, PlaywrightInventoryEntry } from '../evidence/inventory/types';
import type { BrowserStackExecutionEvidence, ExecutionEvidence, PlaywrightExecutionEvidence } from '../evidence/types/execution-evidence';
import type { BrowserStackScope } from '../evidence/types/scope';

type ReporterOptions = { source?: 'playwright' | 'browserstack' };

type FunctionalCapture =
  | {
      source: 'playwright';
      session: ExecutionCaptureSession<PlaywrightScope>;
      observations: ReturnType<typeof createPlaywrightResults>;
    }
  | {
      source: 'browserstack';
      session: ExecutionCaptureSession<BrowserStackScope>;
      observations: ReturnType<typeof createBrowserStackResults>;
    };

export default class ExecutionEvidenceReporter implements Reporter {
  private capture?: FunctionalCapture;
  private outputDirectory?: string;
  private invalid = false;
  private globalError = false;

  constructor(private readonly options: ReporterOptions = {}) {}

  onBegin(config: FullConfig, suite: Suite): void {
    let stage = 'configuration';
    try {
      if (!config.configFile) throw new Error('Missing configuration path');
      const source = this.options.source ?? 'playwright';
      if (source !== 'playwright' && source !== 'browserstack') throw new Error('Unsupported functional source');
      // The SDK may supply a generated configuration. The command must run
      // from the framework repository root, independently checked by discovery.
      const root = source === 'browserstack' ? process.cwd() : dirname(resolve(config.configFile));
      stage = 'scope';
      const scope = source === 'browserstack'
        ? parseBrowserStackScope(process.env.EVIDENCE_SCOPE)
        : parsePlaywrightScope(process.env.EVIDENCE_SCOPE);
      stage = 'inventory';
      const inventory = generateExpectedInventory(root);
      const expected = selectExpectedInventory(inventory, scope);

      stage = 'discovery reconciliation';
      const discovered = suite.allTests().map(test => ({
        ...extractPlaywrightMetadata(root, test),
        nativeId: test.id,
      }));
      const context = {
        frameworkRoot: root,
        applicationRoot: process.env.EVIDENCE_APPLICATION_ROOT,
        inventory,
      };

      if (scope.source === 'browserstack') {
        const observations = createBrowserStackResults(
          expected.filter((entry): entry is BrowserStackInventoryEntry => entry.source === 'browserstack'),
          discovered,
        );
        stage = 'repository provenance';
        this.capture = {
          source: 'browserstack',
          observations,
          session: beginExecutionCapture({ ...context, scope }),
        };
      } else {
        const observations = createPlaywrightResults(
          expected.filter((entry): entry is PlaywrightInventoryEntry => entry.source === 'playwright'),
          discovered,
        );
        stage = 'repository provenance';
        this.capture = {
          source: 'playwright',
          observations,
          session: beginExecutionCapture({ ...context, scope }),
        };
      }
      this.outputDirectory = resolve(root, 'evidence-results');
      console.log(`[Execution Evidence] Capturing ${expected.length} expected execution(s).`);
    } catch {
      this.invalid = true;
      console.error(`[Execution Evidence] Preflight failed at ${stage}.`);
    }
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (this.invalid || !this.capture) return;
    try {
      this.capture.observations.record(test.id, captureFunctionalAttempt(test.expectedStatus, result));
    } catch {
      this.invalid = true;
      console.error('[Execution Evidence] Unable to capture a consistent attempt history.');
    }
  }

  onError(): void {
    // Internal runner failures are not ordinary functional failures.
    // Do not persist raw error content.
    this.globalError = true;
  }

  async onEnd(result: FullResult): Promise<{ status: 'failed' } | void> {
    const reject = (): { status: 'failed' } | void => {
      console.error('[Execution Evidence] No validated evidence artifact written.');
      // Do not replace an interrupted/timed-out native execution status.
      if (result.status === 'passed') return { status: 'failed' };
    };

    const { capture, outputDirectory } = this;
    if (this.invalid || !capture || !outputDirectory) return reject();
    const { observations } = capture;

    try {
      // Discovery-only invocations must never publish a fictitious execution.
      if (result.status === 'passed' && !observations.observationCount) return reject();

      const executionStatus = classifyPlaywrightExecution(
        result.status,
        this.globalError,
        observations.hasStarted,
      );
      let provisional: ExecutionEvidence;
      if (capture.source === 'browserstack') {
        const evidence: BrowserStackExecutionEvidence = {
          ...capture.session.finish(executionStatus),
          source: 'browserstack',
          completeness: 'missing',
          capabilities: executionStatus === 'failed-to-start' ? [] : capture.observations.capabilities(),
        };
        provisional = evidence;
      } else {
        const evidence: PlaywrightExecutionEvidence = {
          ...capture.session.finish(executionStatus),
          source: 'playwright',
          completeness: 'missing',
          capabilities: executionStatus === 'failed-to-start' ? [] : capture.observations.capabilities(),
        };
        provisional = evidence;
      }
      const inventory = capture.session.inventory;
      const derived = deriveExecutionCompleteness(provisional, inventory);
      if (!derived.valid) {
        console.error('[Execution Evidence] Inventory reconciliation failed.');
        return reject();
      }
      const written = writeExecutionEvidence(derived.evidence, inventory, outputDirectory);
      if (!written.written) {
        console.error(`[Execution Evidence] ${written.validation.stage} validation failed.`);
        return reject();
      }

      const { coverage } = written;
      console.log(`[Execution Evidence] Saved ${written.file}`);
      console.log(`[Execution Evidence] Associated inventory: ${written.inventoryFile}`);
      console.log(`[Execution Evidence] Coverage: ${coverage.complete} complete, ${coverage.partial} partial, ${coverage.missing} missing of ${coverage.expected} expected.`);

      // Never turn a failing native run into a pass. Safeguard violations
      // also remain failing when Playwright's native assessment was a pass.
      if (result.status === 'passed' && (
        executionStatus !== 'completed' ||
        observations.hasSafeguardViolation ||
        derived.evidence.capabilities.some(capability => capability.results.some(
          observation => ['failed', 'unexpected-pass', 'timed-out'].includes(observation.outcome),
        ))
      )) return { status: 'failed' };
    } catch {
      console.error('[Execution Evidence] Finalisation failed; check execution provenance and output directory.');
      return reject();
    }
  }
}
