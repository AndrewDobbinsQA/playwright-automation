/* Pure browser presentation helpers (also exercised by framework tests). */
(function (root) {
  'use strict';
  const repository = 'https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/';
  const portfolio = 'https://andrewdobbinsqa.github.io/playwright-automation/';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const conclusions = {
    success: 'Completed successfully', failure: 'Completed with failure',
    cancelled: 'Cancelled', skipped: 'Skipped', timed_out: 'Timed out',
    action_required: 'Action required', neutral: 'Completed (neutral)',
    stale: 'Stale', startup_failure: 'Failed to start',
  };
  function executionLabel(categories, request) {
    for (const category of categories) {
      const option = category.options.find(item => JSON.stringify(item.request) === JSON.stringify(request));
      if (option) return category.options.length > 1 ? category.label + ' · ' + option.label : category.label;
    }
    return 'Recorded execution';
  }
  function status(row, mode = 'live') {
    if (!row) return { label: 'Ready', description: 'Choose an execution to get started.' };
    if (row.dispatchState === 'uncertain') return {
      label: 'Awaiting confirmation',
      description: 'The dispatch could not be confirmed. New executions remain blocked until the original run can be identified.',
    };
    if (row.dispatchState === 'dispatching') return { label: 'Submitting', description: 'The execution request has been reserved. Waiting for GitHub to accept it.' };
    if (row.dispatchState === 'rejected') return { label: 'Dispatch rejected', description: 'GitHub did not accept this execution request.' };
    if (row.dispatchState === 'unavailable') return { label: 'Dispatch unavailable', description: 'The execution could not be submitted.' };
    // A known, accepted dispatch can precede GitHub's first readable run
    // observation. Do not pretend it is queued or running yet.
    if (row.dispatchState === 'accepted' && !row.run && typeof row.runId === 'string' && /^[1-9]\d*$/.test(row.runId)) return {
      label: 'Submitted',
      description: 'GitHub accepted the workflow. Waiting for its first verified status.',
    };
    if (row.observationUnavailable) return { label: 'Status unavailable', description: 'The run status could not be verified. The execution remains reserved until its status is confirmed.' };
    if (!row.run) return { label: 'Submitted', description: 'The workflow was accepted. Waiting for its first status observation.' };
    if (row.run.status === 'completed') return {
      label: conclusions[row.run.conclusion] || 'Completed',
      description: mode === 'preview' ? 'Simulated workflow conclusion. No live tests were run or evidence published.' :
        'Workflow conclusion for the original attempt. Inspect recorded evidence separately for actual test outcomes.',
    };
    if (row.run.status === 'in_progress') return { label: 'Running', description: mode === 'preview' ? 'The simulated workflow is running.' : 'GitHub Actions is executing the selected workflow.' };
    return { label: 'Queued', description: mode === 'preview' ? 'The simulated workflow is waiting to begin.' : 'The workflow is waiting to begin.' };
  }
  function activity(row, submitting, available) {
    const polling = !!row?.active;
    const working = submitting || (available && row?.active === true &&
      (!row.observationUnavailable || (row.dispatchState === 'accepted' && !row.run && /^[1-9]\d*$/.test(row.runId || ''))) &&
      ['dispatching', 'accepted'].includes(row.dispatchState));
    return {
      working: !!working,
      updates: submitting || !polling ? '' : !available ?
        'Retrying status automatically every 15 seconds.' :
        'Status updates automatically every 15 seconds.',
    };
  }
  function completionFeedback(previous, row, submitting, available) {
    if (submitting || !row) return null;
    const terminal = row.active === false && row.run?.status === 'completed';
    const sameExecution = previous?.id === row.id;
    return {
      id: row.id, active: row.active === true, terminal,
      // Do not replay the entry animation when choosing historical evidence
      // or polling an unchanged terminal run.
      animate: !!(terminal && sameExecution && available &&
        (previous.active || (previous.terminal && previous.animate))),
    };
  }
  function allowanceReset(now = Date.now(), timeZone) {
    // Server allowances still reset at UTC midnight. Present the actual next
    // boundary in the operator's local time, including daylight saving changes.
    const next = new Date((Math.floor(now / 86_400_000) + 1) * 86_400_000);
    const local = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      ...(timeZone ? { timeZone } : {}),
    }).format(next);
    return local === '00:00' ? 'midnight' : local;
  }
  function publication(row, observation, mode, available = true, now = Date.now(), previouslyPublished = false) {
    const feedback = (label, description = '', working = false) => ({ label, description, working });
    if (!row) return feedback('Evidence will appear here when an execution has been recorded and published.');
    if (mode === 'preview') return feedback('Local demonstration only — no live execution evidence will be published.');
    if (['rejected', 'unavailable'].includes(row.dispatchState)) return feedback('No workflow was confirmed for publication.');
    if (row.run?.status !== 'completed') return feedback('Waiting for the workflow to complete.');
    if (observation?.kind === 'published') return feedback(`Published · ${observation.completeness} evidence. View the recorded outcomes for this execution.`);
    // The independent publication policy admits successful and failed runs,
    // not cancelled, skipped, timed out or other terminal conclusions.
    if (!['success', 'failure'].includes(row.run.conclusion)) return feedback('No recorded evidence is expected for this workflow outcome.');
    if (!available || observation?.kind === 'unavailable') return feedback(
      'Results status unavailable',
      'We could not check whether results have been published. We will continue checking automatically.');
    if (!observation || observation.kind === 'not-completed') return feedback(
      'Checking recorded evidence…', 'Results will appear automatically when available.');
    if (observation.kind === 'pending') {
      if (previouslyPublished) return feedback('Checking recorded evidence…',
        'Results were previously published. We’re checking whether they are still available.');
      const observedAt = Date.parse(row.completedObservedAt);
      const delayed = Number.isFinite(observedAt) && now - observedAt >= 180_000;
      return feedback('Preparing results…', delayed ?
        'Results are taking longer than expected to appear. We’ll continue checking automatically.' :
        'Your results are being verified and published. This usually takes one to two minutes. Results will appear automatically.', true);
    }
    return feedback('Publication status unavailable.');
  }
  function headlines(observation, mode) {
    if (mode !== 'live' || observation?.kind !== 'published' || !Array.isArray(observation.headlines) ||
        !evidenceLink(observation, mode)) return [];
    const seen = new Set();
    const rows = [];
    for (const row of observation.headlines) {
      if (!row || !['functional', 'performance'].includes(row.kind) || seen.has(row.kind) ||
          !['selected', 'passed', 'failed', 'expectedFailures', 'other', 'notRecorded'].every(key =>
            Number.isSafeInteger(row[key]) && row[key] >= 0) ||
          row.selected <= row.notRecorded ||
          row.passed + row.failed + row.expectedFailures + row.other + row.notRecorded !== row.selected ||
          (row.kind === 'performance' && row.expectedFailures !== 0)) return [];
      seen.add(row.kind);
      const metrics = [
        { label: 'Passed / selected', value: row.passed + ' / ' + row.selected },
        { label: 'Failed', value: String(row.failed) },
      ];
      if (row.kind === 'functional') metrics.push({ label: 'Expected failures', value: String(row.expectedFailures) });
      if (row.other) metrics.push({ label: 'Other outcomes', value: String(row.other) });
      if (row.notRecorded) metrics.push({ label: 'Not recorded', value: String(row.notRecorded) });
      rows.push({
        label: observation.evidenceUrl.includes('/full-regression.html?') ?
          (row.kind === 'functional' ? 'Functional tests' : 'Performance workloads') :
          (row.kind === 'performance' ? 'Performance workloads' : ''),
        metrics,
      });
    }
    return rows;
  }
  const readinessLabels = {
    ready: 'Ready', review: 'Review required',
    'not-ready': 'Not ready', 'insufficient-evidence': 'Insufficient evidence',
  };
  const readinessReasons = {
    'unexpected-failures': 'Unexpected functional failures were recorded.',
    'performance-threshold-failures': 'Performance thresholds were breached.',
    'incomplete-evidence': 'Required regression evidence is incomplete or missing.',
    'unverified-revision': 'The tested revision could not be verified as a clean release candidate.',
    'expected-failures': 'Verified expected failures require consideration before a release decision.',
    'flaky-tests': 'Flaky tests require investigation.',
    'unexpected-passes': 'Unexpected passes require investigation.',
    retries: 'Test retries require consideration.',
  };
  function readiness(row, observation, mode, now = Date.now()) {
    const link = evidenceLink(observation, mode);
    if (row?.request?.kind !== 'full-regression' || row.run?.status !== 'completed' ||
        !link.startsWith(portfolio + 'full-regression.html?record=')) return null;
    const value = observation.readiness;
    if (!value || value.policyVersion !== 1 ||
        link !== portfolio + 'full-regression.html?record=' + value.regressionId + '#evidence-heading' ||
        !Object.hasOwn(readinessLabels, value.status) || !Array.isArray(value.reasons) ||
        !value.reasons.every(reason => Object.hasOwn(readinessReasons, reason)) ||
        new Set(value.reasons).size !== value.reasons.length) return null;
    const assessedAt = Date.parse(value.assessedAt);
    const freshUntil = Date.parse(value.freshUntil);
    if (!Number.isFinite(assessedAt) || !Number.isFinite(freshUntil) ||
        freshUntil - assessedAt !== 7 * 86400000) return null;
    const expectedStatus = value.reasons.some(reason => ['unexpected-failures', 'performance-threshold-failures'].includes(reason)) ? 'not-ready' :
      value.reasons.some(reason => ['incomplete-evidence', 'unverified-revision'].includes(reason)) ? 'insufficient-evidence' :
      value.reasons.length ? 'review' : 'ready';
    if (value.status !== expectedStatus) return null;
    return {
      status: value.status, label: readinessLabels[value.status],
      description: value.reasons.length ? value.reasons.map(reason => readinessReasons[reason]).join(' ') :
        'All required regression criteria have been met. No concerns identified within the assessed evidence.',
      freshness: (now < assessedAt ? 'Evidence timestamp is in the future. Not applicable to a current release.' :
        now >= freshUntil ? 'Recorded assessment · evidence is seven days old or older and is insufficient for a current release.' :
        'Assessment applies to the recorded regression only.') +
        ' This assessment informs release decisions and does not constitute release approval.',
    };
  }
  function blocked(limits, request, now = Date.now()) {
    if (!limits) return 'Execution availability could not be verified.';
    if (limits.active) return 'An execution is already active.';
    if (limits.usedToday >= limits.daily) return 'The daily execution allowance has been reached.';
    if (request.kind === 'browserstack' && limits.browserStackUsedToday >= limits.browserStackDaily) return 'The daily cloud browser allowance has been reached.';
    if (limits.nextReservationAt && Date.parse(limits.nextReservationAt) > now) return 'Please wait for the dispatch interval before starting another execution.';
    return '';
  }
  const denied = {
    'invalid-request': 'The requested execution is not supported.',
    'idempotency-conflict': 'The submission reference was already associated with a different request.',
    'active-execution': 'An execution is already active.',
    'daily-limit': 'The daily execution allowance has been reached.',
    'browserstack-limit': 'The daily cloud browser allowance has been reached.',
    'dispatch-interval': 'Please wait for the dispatch interval before starting another execution.',
    unavailable: 'The submission could not be confirmed. Check the same submission before starting another execution.',
  };
  function workflowLink(row, mode) {
    if (mode !== 'live' || !row || typeof row.runId !== 'string' || !/^[1-9]\d*$/.test(row.runId)) return '';
    return repository + row.runId;
  }
  function evidenceLink(observation, mode) {
    if (mode !== 'live' || observation?.kind !== 'published' || typeof observation.evidenceUrl !== 'string') return '';
    const rule = /^(?:full-regression\.html|capabilities\/(?:standalone-ui|standalone-api|standalone-database|combined-ui-api|combined-ui-api-database|api-performance)\.html)\?record=[A-Za-z0-9][A-Za-z0-9_-]{0,127}#evidence-heading$/;
    return observation.evidenceUrl.startsWith(portfolio) && rule.test(observation.evidenceUrl.slice(portfolio.length)) ? observation.evidenceUrl : '';
  }
  function recordedFinish(row, observation, mode) {
    if (row?.run?.status !== 'completed' || !evidenceLink(observation, mode)) return null;
    const finish = observation.finish;
    if (typeof finish?.at !== 'string' || !finish.at.endsWith('Z') ||
        !Number.isFinite(Date.parse(finish.at)) || typeof finish.completed !== 'boolean') return null;
    const full = row.request?.kind === 'full-regression';
    if (full !== observation.evidenceUrl.startsWith(portfolio + 'full-regression.html?record=')) return null;
    const completed = finish.completed && observation.completeness === 'complete';
    return { at: finish.at, label: (full ? 'Regression' : 'Execution') + (completed ? ' completed at' : ' finished at') };
  }
  function validPending(value, categories) {
    return value && typeof value.key === 'string' && uuid.test(value.key) &&
      categories.some(category => category.options.some(option => JSON.stringify(option.request) === JSON.stringify(value.request)));
  }
  const model = { executionLabel, status, activity, completionFeedback, allowanceReset, publication, headlines, readiness, blocked, denied, workflowLink, evidenceLink, recordedFinish, validPending };
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.SelfServiceConsoleModel = model;
})(globalThis);
