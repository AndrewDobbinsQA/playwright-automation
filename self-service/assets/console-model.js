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
  function activity(row, observation, mode, submitting, available) {
    const waitingForPublication = mode === 'live' && row?.run?.status === 'completed' &&
      (!observation || observation.kind !== 'published');
    const polling = !!row?.active || waitingForPublication;
    const working = submitting || (available && row?.active === true &&
      !row.observationUnavailable && ['dispatching', 'accepted'].includes(row.dispatchState));
    return {
      working: !!working,
      updates: submitting || !polling ? '' : !available ?
        'Retrying status automatically every 15 seconds.' : waitingForPublication && !row.active ?
        'Evidence publication is checked automatically every 15 seconds.' :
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
  function publication(row, observation, mode) {
    if (!row) return 'Evidence will appear here when an execution has been recorded and published.';
    if (mode === 'preview') return 'Local demonstration only — no live execution evidence will be published.';
    if (['rejected', 'unavailable'].includes(row.dispatchState)) return 'No workflow was confirmed for publication.';
    if (row.run?.status !== 'completed') return 'Waiting for the workflow to complete.';
    if (!observation || observation.kind === 'pending' || observation.kind === 'not-completed') return 'Workflow complete. Waiting for independently verified evidence to be published.';
    if (observation.kind === 'unavailable') return 'Publication status is currently unavailable. Checking again automatically.';
    if (observation.kind === 'published') return `Published · ${observation.completeness} evidence. View the recorded outcomes for this execution.`;
    return 'Publication status unavailable.';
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
  function validPending(value, categories) {
    return value && typeof value.key === 'string' && uuid.test(value.key) &&
      categories.some(category => category.options.some(option => JSON.stringify(option.request) === JSON.stringify(value.request)));
  }
  const model = { executionLabel, status, activity, completionFeedback, allowanceReset, publication, blocked, denied, workflowLink, evidenceLink, validPending };
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.SelfServiceConsoleModel = model;
})(globalThis);
