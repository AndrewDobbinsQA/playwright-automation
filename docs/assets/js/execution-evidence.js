// Only consumes the dashboard projection; raw evidence and inventories are
// never requested by the capability pages.
(() => {
  'use strict';

  const section = document.querySelector('[data-evidence-capability]');
  if (!section) return;

  const status = section.querySelector('.evidence-status');
  const content = section.querySelector('.evidence-content');
  const archive = document.querySelector('.evidence-archive');
  const capabilityId = section.dataset.evidenceCapability;
  const SEARCH_THRESHOLD = 10;
  const GROUP_PAGE_SIZE = 10;
  const COPY_CONFIRMATION_MS = 2500;
  let revisionDisclosureId = 0;
  let searchInputId = 0;
  const labels = {
    passed: 'Passed', failed: 'Failed', flaky: 'Flaky',
    'expected-failure': 'Verified expected failure', 'unexpected-pass': 'Unexpected pass',
    skipped: 'Skipped', 'timed-out': 'Timed out', interrupted: 'Interrupted',
    'not-assessed': 'Not assessed', 'not-recorded': 'Not recorded', completed: 'Completed',
    'failed-to-start': 'Failed to start', cancelled: 'Cancelled',
    complete: 'Complete', partial: 'Partial', missing: 'Missing',
  };
  const functionalOutcomes = [
    'passed', 'failed', 'flaky', 'expected-failure', 'unexpected-pass',
    'skipped', 'timed-out', 'interrupted', 'not-recorded',
  ];
  const sourceLabels = { playwright: 'Playwright', browserstack: 'BrowserStack', k6: 'k6' };
  const projectLabels = {
    chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit',
    api: 'REST API', database: 'Database',
    'combined-chromium': 'Chromium', 'combined-firefox': 'Firefox',
    'combined-webkit': 'WebKit',
    'browserstack-chrome-windows': 'Chrome / Windows 11',
    'browserstack-edge-windows': 'Edge / Windows 11',
    'browserstack-firefox-windows': 'Firefox / Windows 11',
  };
  const scenarioLabels = {
    'catalogue-browsing': 'Catalogue browsing', 'product-details': 'Product details',
  };
  const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC',
  });

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = String(value);
    return node;
  }

  function requireValue(condition) {
    if (!condition) throw new Error('Invalid dashboard projection');
  }

  function count(value) {
    requireValue(Number.isSafeInteger(value) && value >= 0);
    return number.format(value);
  }

  function metric(value) {
    requireValue(typeof value === 'number' && Number.isFinite(value) && value >= 0);
    return number.format(value);
  }

  function time(timestamp) {
    requireValue(typeof timestamp === 'string' && timestamp.endsWith('Z') &&
      Number.isFinite(Date.parse(timestamp)));
    const node = element('time', '', date.format(new Date(timestamp)));
    node.dateTime = timestamp;
    node.title = date.format(new Date(timestamp)) + ' UTC';
    return node;
  }

  function coverageLabel(coverage) {
    requireValue(['complete', 'partial', 'missing'].includes(coverage.completeness));
    requireValue(coverage.complete + coverage.partial + coverage.missing === coverage.expected);
    const assessed = count(coverage.complete);
    count(coverage.partial);
    count(coverage.missing);
    count(coverage.expected);
    if (coverage.completeness === 'complete') {
      requireValue(coverage.complete === coverage.expected && coverage.expected > 0);
      return 'Complete evidence · all selected executions assessed';
    }
    return `${labels[coverage.completeness]} evidence · ${assessed}/${count(coverage.expected)} assessed · ${count(coverage.partial)} partial · ${count(coverage.missing)} missing`;
  }

  function logicalTestTitle(test) {
    requireValue(Array.isArray(test.titlePath) && test.titlePath.length > 0 &&
      test.titlePath.every(part => typeof part === 'string' && part.trim()));
    return test.titlePath.join(' › ');
  }

  function scopeLabel(scope, result) {
    requireValue(Object.hasOwn(sourceLabels, scope.source));
    const mode = scope.mode === 'full' ? 'Full configured suite' : 'Targeted execution';
    requireValue(['full', 'targeted'].includes(scope.mode));
    if (result.kind === 'functional') {
      const projects = result.selection.projects.map(project => {
        requireValue(Object.hasOwn(projectLabels, project));
        return projectLabels[project];
      });
      return `${projects.join(', ')} · ${mode}`;
    }
    return scope.mode === 'full' ? mode : scope.scenarios
      .map(scenario => scenarioLabels[scenario] ?? scenario).join(', ') + ' · ' + mode;
  }

  function selectionSummary(scope, result, card) {
    if (result.kind !== 'functional') return;
    const tests = result.selection.logicalTests;
    requireValue(Array.isArray(tests) && tests.length > 0);
    const explicit = scope.source === 'browserstack' ||
      (scope.source === 'playwright' && scope.mode === 'targeted' && scope.testIds !== undefined);

    if (explicit && tests.length === 1) {
      card.append(element('p', 'evidence-test-title', logicalTestTitle(tests[0])));
    } else if (explicit) {
      const selection = element('details', 'evidence-selection');
      selection.append(element('summary', '', `Selected tests (${count(tests.length)})`));
      selection.append(searchableTests(tests, 'evidence-test-list', test =>
        element('li', '', logicalTestTitle(test)),
      ));
      card.append(selection);
    } else {
      card.append(element('p', 'evidence-scope', `${count(tests.length)} selected logical test${tests.length === 1 ? '' : 's'} · ${count(result.coverage.expected)} selected execution${result.coverage.expected === 1 ? '' : 's'}`));
    }
  }

  function row(list, name, value) {
    const item = element('div');
    item.append(element('dt', '', name), element('dd', '', value));
    list.append(item);
  }

  function shortOutcome(entry) {
    const result = entry.result;
    // A missing observation is not a failed test.
    const summary = `${count(result.outcomes.passed)}/${count(result.coverage.expected)} passed · ${count(result.outcomes.failed)} failed`;
    const expectedFailures = result.kind === 'functional' ? result.outcomes['expected-failure'] : 0;
    return expectedFailures > 0
      ? `${summary} · ${outcomeCount('expected-failure', expectedFailures)}`
      : summary;
  }

  function outcomeCount(outcome, quantity) {
    const label = labels[outcome].toLowerCase();
    return `${count(quantity)} ${label}${quantity > 1 && outcome === 'expected-failure' ? 's' : ''}`;
  }

  function countedDisclosure(label, quantity, noun, showSingle = true) {
    const summary = element('summary', 'evidence-counted-summary');
    summary.append(element('span', 'evidence-disclosure-label', label));
    if (showSingle || quantity !== 1) {
      summary.append(element('span', 'evidence-disclosure-count',
        `${count(quantity)} ${noun}${quantity === 1 ? '' : 's'}`));
    }
    return summary;
  }

  function searchControl(labelText, placeholder, inputClass, onInput) {
    const container = element('div', 'evidence-search-control');
    const label = element('label', 'evidence-search-label', labelText);
    const field = element('div', 'evidence-search-field');
    const search = element('input', inputClass);
    search.id = `evidence-search-${++searchInputId}`;
    label.setAttribute('for', search.id);
    search.type = 'search';
    search.placeholder = placeholder;
    search.autocomplete = 'off';
    const clear = element('button', 'evidence-search-clear');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'Clear search');
    clear.title = 'Clear search';
    const icon = element('span', 'evidence-search-clear-icon');
    icon.setAttribute('aria-hidden', 'true');
    clear.append(icon);
    clear.hidden = true;
    function update() {
      clear.hidden = !search.value;
      onInput(search.value.trim().toLowerCase());
    }
    search.addEventListener('input', update);
    clear.addEventListener('click', () => {
      search.value = '';
      search.focus();
      update();
    });
    field.append(search, clear);
    container.append(label, field);
    return container;
  }

  function searchableTests(tests, listClass, renderItem, individualOutcomes = false) {
    const container = element('div', 'evidence-test-collection');
    const list = element('ul', listClass);
    if (listClass === 'evidence-identity-list') list.setAttribute('role', 'list');
    const entries = tests.map(test => {
      const item = renderItem(test);
      requireValue(typeof test.file === 'string');
      list.append(item);
      return { item, test, terms: `${logicalTestTitle(test)} ${test.file}`.toLowerCase() };
    });

    const hasSearch = tests.length >= SEARCH_THRESHOLD;
    if (hasSearch || individualOutcomes) {
      const controls = element('div', 'evidence-test-filters');
      const matches = element('p', 'evidence-search-count');
      matches.setAttribute('role', 'status');
      let query = '';
      let outcome = 'all';

      function filter() {
        let visible = 0;
        for (const { item, test, terms } of entries) {
          const matchesOutcome = outcome === 'all' || test.executions?.some(execution =>
            (execution.outcome ?? 'not-recorded') === outcome);
          item.hidden = !terms.includes(query) || !matchesOutcome;
          if (!item.hidden) visible++;
        }
        matches.textContent = visible || individualOutcomes
          ? `Showing ${count(visible)} of ${count(tests.length)} tests${visible ? '' : ' · No matching tests'}`
          : 'No matching tests';
      }

      if (hasSearch) {
        controls.append(searchControl('Search test titles or files', 'Search tests',
          'evidence-test-search', value => { query = value; filter(); }));
      }
      if (individualOutcomes) {
        const control = element('div', 'evidence-outcome-control');
        const label = element('label', 'evidence-search-label', 'Outcome');
        const select = element('select', 'evidence-outcome-filter');
        select.id = `evidence-outcome-${++searchInputId}`;
        label.setAttribute('for', select.id);
        for (const value of ['all', ...functionalOutcomes]) {
          const option = element('option', '', value === 'all' ? 'All outcomes' : labels[value]);
          option.value = value;
          select.append(option);
        }
        select.value = 'all';
        select.addEventListener('change', () => { outcome = select.value; filter(); });
        const field = element('div', 'evidence-outcome-field');
        field.append(select);
        control.append(label, field);
        controls.append(control);
      }
      if (hasSearch && individualOutcomes) controls.className += ' evidence-test-filters-combined';
      container.append(controls, matches);
      filter();
    }

    container.append(list);
    return container;
  }

  function copyIcon(state) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('class', `evidence-copy-icon evidence-icon-${state}`);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    const path = document.createElementNS(namespace, 'path');
    if (state === 'copy') {
      const rectangle = document.createElementNS(namespace, 'rect');
      rectangle.setAttribute('x', '8');
      rectangle.setAttribute('y', '8');
      rectangle.setAttribute('width', '12');
      rectangle.setAttribute('height', '12');
      rectangle.setAttribute('rx', '2');
      svg.append(rectangle);
      path.setAttribute('d', 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2');
    } else {
      path.setAttribute('d', 'M5 12l4 4L19 6');
    }
    svg.append(path);
    return svg;
  }

  function copyButton(value, name, feedback, onFailure) {
    const button = element('button', 'evidence-copy-button');
    button.type = 'button';
    button.setAttribute('aria-label', `Copy full ${name}`);
    button.title = `Copy full ${name}`;
    button.dataset.copyState = 'idle';
    button.append(copyIcon('copy'), copyIcon('check'));
    let timer;
    let request = 0;

    button.addEventListener('click', async () => {
      const current = ++request;
      clearTimeout(timer);
      button.dataset.copyState = 'idle';
      feedback.dataset.state = '';
      feedback.textContent = '';
      try {
        await navigator.clipboard.writeText(value);
        if (current !== request) return;
        button.dataset.copyState = 'copied';
        feedback.textContent = `Copied full ${name}.`;
        timer = setTimeout(() => {
          button.dataset.copyState = 'idle';
          feedback.textContent = '';
        }, COPY_CONFIRMATION_MS);
      } catch {
        if (current !== request) return;
        // Keep the complete value available for manual selection.
        onFailure?.();
        feedback.dataset.state = 'error';
        feedback.textContent = 'Unable to copy automatically. Select the full value to copy it.';
      }
    });
    return button;
  }

  function copyFeedback() {
    const feedback = element('span', 'evidence-copy-feedback');
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    feedback.setAttribute('aria-atomic', 'true');
    return feedback;
  }

  function revisionRow(list, name, revision) {
    requireValue(['clean', 'dirty', 'unknown'].includes(revision.workingTreeState));
    requireValue(revision.commitSha === null || /^[a-f0-9]{40}$/.test(revision.commitSha));
    const item = element('div');
    const value = element('dd', 'evidence-revision');
    item.append(element('dt', '', name), value);
    list.append(item);

    if (revision.commitSha === null) {
      value.textContent = `Unavailable · ${revision.workingTreeState}`;
      return;
    }

    const controls = element('div', 'evidence-revision-controls');
    const heading = element('button', 'evidence-revision-toggle',
      `${revision.commitSha.slice(0, 12)} · ${revision.workingTreeState}`);
    heading.type = 'button';
    const full = element('div', 'evidence-full-revision');
    full.id = `evidence-revision-${++revisionDisclosureId}`;
    heading.setAttribute('aria-controls', full.id);
    full.append(element('span', 'evidence-technical-label', 'Full commit SHA'),
      element('code', 'evidence-full-sha', revision.commitSha));

    function setExpanded(expanded) {
      heading.setAttribute('aria-expanded', String(expanded));
      full.hidden = !expanded;
    }

    setExpanded(false);
    heading.addEventListener('click', () => setExpanded(full.hidden));
    const feedback = copyFeedback();
    controls.append(heading, copyButton(revision.commitSha,
      `${name.toLowerCase()} commit SHA`, feedback, () => setExpanded(true)));
    // Keep the expanded details out of the header layout, so the copy
    // control stays beside the abbreviated revision at either state.
    value.append(controls, full, feedback);
  }

  function identityDetails(test) {
    const detail = element('div', 'evidence-identity-detail');
    const identity = element('div', 'evidence-identity-value');
    const controls = element('div', 'evidence-identity-controls');
    const feedback = copyFeedback();
    controls.append(element('code', 'evidence-canonical-id', test.testId),
      copyButton(test.testId, 'test ID', feedback));
    identity.append(controls, feedback);
    detail.append(element('span', 'evidence-technical-label', 'Test ID'),
      identity,
      element('span', 'evidence-technical-label', 'Test file'),
      element('span', 'evidence-test-file', test.file));
    return detail;
  }

  // Previous version-one dashboard snapshots contained identity metadata only.
  // Validate the additive projection when present; never infer individual
  // outcomes from capability totals or fabricate a missing project execution.
  function hasIndividualOutcomes(result) {
    const tests = result.selection.logicalTests;
    if (tests.every(test => !Object.hasOwn(test, 'executions'))) return false;
    const observed = Object.fromEntries(functionalOutcomes.map(outcome => [outcome, 0]));
    const projects = new Set();
    for (const test of tests) {
      requireValue(Array.isArray(test.executions) && test.executions.length > 0);
      const seen = new Set();
      for (const execution of test.executions) {
        requireValue(result.selection.projects.includes(execution.project) &&
          Object.hasOwn(projectLabels, execution.project) && !seen.has(execution.project));
        seen.add(execution.project);
        projects.add(execution.project);
        requireValue(execution.outcome === null ||
          (functionalOutcomes.includes(execution.outcome) && execution.outcome !== 'not-recorded'));
        requireValue(Array.isArray(execution.verifiedIssueUrls) &&
          execution.verifiedIssueUrls.every(url => typeof url === 'string' && url.length > 0) &&
          (execution.outcome === 'expected-failure'
            ? execution.verifiedIssueUrls.length > 0 : execution.verifiedIssueUrls.length === 0));
        observed[execution.outcome ?? 'not-recorded']++;
      }
    }
    requireValue(result.selection.projects.every(project => projects.has(project)));
    requireValue(functionalOutcomes.filter(outcome => outcome !== 'not-recorded')
      .every(outcome => observed[outcome] === result.outcomes[outcome]));
    const missing = observed['not-recorded'];
    const partial = observed.skipped + observed.interrupted;
    requireValue(result.coverage.missing === missing && result.coverage.partial === partial &&
      result.coverage.expected === Object.values(observed).reduce((sum, value) => sum + value, 0) &&
      result.recordedResults === result.coverage.expected - missing &&
      result.coverage.complete === result.recordedResults - partial);
    return true;
  }

  function individualOutcome(executions) {
    if (executions.length === 1) return labels[executions[0].outcome ?? 'not-recorded'];
    return functionalOutcomes.map(outcome => ({
      outcome,
      quantity: executions.filter(execution => (execution.outcome ?? 'not-recorded') === outcome).length,
    })).filter(({ quantity }) => quantity > 0)
      .map(({ outcome, quantity }) => outcomeCount(outcome, quantity)).join(' · ');
  }

  function issueReference(value) {
    // The validated evidence contract permits HTTPS issue references. Do not
    // turn malformed URLs or URLs with embedded credentials into active links.
    try {
      const url = new URL(value);
      if (!value.startsWith('https://') || url.protocol !== 'https:' ||
          !url.hostname || url.username || url.password) return undefined;
      const githubIssue = url.hostname === 'github.com' &&
        /^\/[^/]+\/[^/]+\/issues\/([1-9][0-9]*)\/?$/.exec(url.pathname);
      const link = element('a', 'evidence-issue-link',
        githubIssue ? `View GitHub issue #${githubIssue[1]}` : `View associated issue (${url.hostname})`);
      link.href = url.href;
      return link;
    } catch {
      return undefined;
    }
  }

  function individualDetails(test, showProjects) {
    const details = element('div', 'evidence-individual-details');
    const projects = element('dl', 'evidence-project-results');
    const references = new Map();
    for (const execution of test.executions) {
      const project = projectLabels[execution.project];
      if (showProjects) {
        const item = element('div', 'evidence-project-result');
        item.append(element('dt', 'evidence-project-name', project),
          element('dd', 'evidence-project-outcome', labels[execution.outcome ?? 'not-recorded']));
        projects.append(item);
      }
      for (const url of execution.verifiedIssueUrls) {
        const names = references.get(url) ?? new Set();
        names.add(project);
        references.set(url, names);
      }
    }
    if (showProjects) details.append(projects);
    if (references.size) {
      const issues = element('div', 'evidence-issue-references');
      issues.append(element('span', 'evidence-technical-label',
        references.size === 1 ? 'Associated defect' : 'Associated defects'));
      for (const [url, names] of references) {
        const item = element('div', 'evidence-issue-reference');
        if (names.size < test.executions.length) {
          item.append(element('span', 'evidence-issue-projects', [...names].join(', ')));
        }
        item.append(issueReference(url) ??
          element('span', '', 'Issue link unavailable'));
        issues.append(item);
      }
      details.append(issues);
    }
    details.append(identityDetails(test));
    return details;
  }

  function testDetails(result) {
    const tests = result.selection.logicalTests;
    const individual = hasIndividualOutcomes(result);
    const technical = element('details', 'evidence-test-identities');
    technical.append(countedDisclosure('Test details', tests.length, 'test', false));
    if (!individual) technical.append(element('p', 'evidence-outcomes-unavailable',
      'Individual outcomes unavailable in this snapshot.'));

    function appendOutcome(summary, test) {
      if (individual) {
        summary.className += ' evidence-identity-summary-with-outcomes';
        summary.append(element('span', 'evidence-individual-title', logicalTestTitle(test)),
          element('strong', 'evidence-individual-outcome', individualOutcome(test.executions)));
      } else {
        summary.textContent = logicalTestTitle(test);
      }
    }
    // The enclosing result already identifies a single selected project.
    // Retain project associations whenever the selection spans multiple projects.
    const details = individual
      ? test => individualDetails(test, result.selection.projects.length > 1)
      : identityDetails;

    if (tests.length === 1) {
      const test = tests[0];
      const single = element('div', 'evidence-single-identity');
      const heading = element('div', 'evidence-single-heading');
      appendOutcome(heading, test);
      single.append(heading, details(test));
      technical.append(single);
    } else {
      technical.append(searchableTests(tests, 'evidence-identity-list', test => {
        const item = element('li', 'evidence-identity-item');
        const disclosure = element('details', 'evidence-identity-disclosure');
        const summary = element('summary', 'evidence-identity-summary');
        appendOutcome(summary, test);
        disclosure.append(summary, details(test));
        item.append(disclosure);
        return item;
      }, individual));
    }
    return technical;
  }

  function provenance(entry) {
    const details = element('details', 'evidence-provenance');
    details.append(element('summary', '', 'Execution details'));
    const list = element('dl', 'result-breakdown evidence-revisions');
    row(list, 'Execution ID', entry.executionId);
    revisionRow(list, 'Framework', entry.provenance.framework);
    revisionRow(list, 'Application', entry.provenance.application);
    details.append(list);
    if (entry.result.kind === 'functional') {
      details.append(testDetails(entry.result));
    }
    if (entry.provenance.origin === 'github-actions') {
      row(list, 'Workflow', entry.provenance.workflow);
      row(list, 'Run attempt', count(entry.provenance.runAttempt));
      row(list, 'Git ref', entry.provenance.ref);
      if (/^[1-9][0-9]*$/.test(entry.provenance.runId)) {
        const link = element('a', '', 'View GitHub Actions execution');
        link.href = `https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/${entry.provenance.runId}`;
        details.append(link);
        return details;
      }
    }
    return details;
  }

  function bar(value, expected) {
    requireValue(value <= expected);
    const track = element('div', 'result-bar');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span');
    fill.style.setProperty('--result-width', `${expected ? value / expected * 100 : 0}%`);
    track.append(fill);
    return track;
  }

  // Derive visual limits from the assessed, workload-tagged thresholds.
  // Unsupported expressions remain available as text, never as guessed limits.
  function visualThreshold(result, metricName, expression, unit) {
    const threshold = result.thresholds.find(item =>
      item.metric === metricName && item.unit === unit && expression.test(item.expression));
    if (!threshold) return undefined;
    const limit = Number(expression.exec(threshold.expression)[1]);
    requireValue(Number.isFinite(limit) && limit >= 0);
    requireValue(Object.hasOwn(labels, threshold.outcome));
    return { limit, outcome: threshold.outcome };
  }

  const durationMetric = 'http_req_duration{phase:workload}';
  const requestMetric = 'http_reqs{phase:workload}';
  const p95Expression = /^p\(95\)<([0-9]+(?:\.[0-9]+)?)$/;
  const p99Expression = /^p\(99\)<([0-9]+(?:\.[0-9]+)?)$/;
  const requestExpression = /^count>=([0-9]+)$/;

  function visualScale(values) {
    // A common zero-based scale for each metric family in the selected run.
    // Leave space beyond the largest observed value or configured limit.
    const maximum = Math.max(1, ...values);
    const padded = maximum + maximum / 10;
    const rounded = Math.ceil(padded / 50) * 50;
    return Number.isFinite(rounded) ? rounded : maximum;
  }

  function performanceMetric(label, value, maximum, unit, threshold, comparison) {
    requireValue(Number.isFinite(value) && value >= 0 && value <= maximum);
    const item = element('div', 'evidence-performance-metric');
    const heading = element('div', 'evidence-metric-heading');
    heading.append(element('span', '', label), element('strong', '', `${metric(value)}${unit}`));
    item.append(heading);
    const track = element('div', 'evidence-metric-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span', 'evidence-metric-fill');
    fill.style.setProperty('--metric-width', `${value / maximum * 100}%`);
    track.append(fill);
    if (threshold) {
      const marker = element('span', 'evidence-metric-limit');
      marker.style.setProperty('--limit-position', `${threshold.limit / maximum * 100}%`);
      track.append(marker);
    }
    item.append(track);
    if (threshold) {
      const note = element('div', 'evidence-metric-note');
      note.append(element('span', '', `${comparison}${metric(threshold.limit)}${unit}`),
        element('strong', `evidence-metric-status evidence-metric-status-${threshold.outcome}`, labels[threshold.outcome]));
      item.append(note);
    }
    return item;
  }

  function scaleCaption(maximum, unit) {
    const scale = element('div', 'evidence-metric-scale');
    scale.append(element('span', '', `0${unit}`), element('span', '', `${metric(maximum)}${unit}`));
    return scale;
  }

  const thresholdStatisticLabels = {
    avg: 'Average response time',
    min: 'Minimum response time',
    med: 'Median response time',
    max: 'Maximum response time',
    'p(90)': '90th percentile response time',
    'p(95)': '95th percentile response time',
    'p(99)': '99th percentile response time',
  };
  const thresholdComparisonLabels = {
    '<': 'Below', '<=': 'At most', '>': 'Above', '>=': 'At least', '==': 'Exactly',
  };

  function thresholdDisplayValue(value, unit, exact = false) {
    requireValue(Number.isFinite(value) && value >= 0);
    if (unit === 'milliseconds') return `${exact ? String(value) : metric(value)} ms`;
    if (unit === 'count') return metric(value);
    requireValue(unit === 'ratio' && value <= 1);
    // Preserve the meaning of small nonzero failure rates and near-perfect
    // pass rates. The raw disclosure retains the original numerical value.
    if (!exact && value > 0 && value < 0.00005) return '<0.01%';
    if (!exact && value < 1 && value > 0.99995) return '>99.99%';
    if (exact) {
      const percent = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 15 });
      return `${percent.format(value * 100)}%`;
    }
    return `${metric(value * 100)}%`;
  }

  function describeThreshold(threshold) {
    const match = /^(avg|min|med|max|p\((?:90|95|99)\)|rate|count)(<=|>=|==|<|>)(\d+(?:\.\d+)?)$/
      .exec(threshold.expression);
    if (!match || match[0] !== threshold.expression) return undefined;
    const [, statistic, comparison, rawLimit] = match;
    const limit = Number(rawLimit);
    if (!Number.isFinite(limit)) return undefined;
    let title;
    if (threshold.metric === durationMetric && threshold.unit === 'milliseconds') {
      title = thresholdStatisticLabels[statistic];
    } else if (threshold.metric === 'http_req_failed{phase:workload}' &&
        threshold.unit === 'ratio' && statistic === 'rate' && limit <= 1) {
      title = 'Request failure rate';
    } else if (threshold.metric === 'checks{phase:workload}' &&
        threshold.unit === 'ratio' && statistic === 'rate' && limit <= 1) {
      title = 'Response check pass rate';
    } else if (threshold.metric === requestMetric &&
        threshold.unit === 'count' && statistic === 'count' && Number.isSafeInteger(limit)) {
      title = 'Workload request volume';
    }
    if (!title) return undefined;
    const value = thresholdDisplayValue(limit, threshold.unit, true);
    return {
      title,
      requirement: `${thresholdComparisonLabels[comparison]} ${value}${threshold.unit === 'count' ? ' requests' : ''}`,
    };
  }

  function thresholdAssessments(observations) {
    const details = element('details', 'evidence-provenance');
    details.append(element('summary', '', 'Threshold assessments'));
    const list = element('ul', 'evidence-threshold-assessments');

    for (const threshold of observations) {
      requireValue(Object.hasOwn(labels, threshold.outcome));
      const description = describeThreshold(threshold);
      const item = element('li', 'evidence-threshold-assessment');
      const heading = element('div', 'evidence-threshold-heading');
      heading.append(element('strong', '', description?.title ?? 'Additional threshold'),
        element('span', 'evidence-threshold-outcome', labels[threshold.outcome]));
      const measurement = element('div', 'evidence-threshold-measurement');
      const actual = element('span', 'evidence-threshold-recorded', 'Recorded: ');
      actual.append(element('strong', '', threshold.actualValue === undefined
        ? 'Not recorded' : thresholdDisplayValue(threshold.actualValue, threshold.unit)));
      measurement.append(element('span', 'evidence-threshold-requirement',
        description ? `Requirement: ${description.requirement}` : 'Requirement: See raw k6 expression'), actual);
      item.append(heading, measurement);
      list.append(item);
    }
    details.append(list, rawThresholdExpressions(observations));
    return details;
  }

  function rawThresholdExpressions(observations) {
    const raw = element('details', 'evidence-raw-thresholds');
    raw.append(element('summary', '', 'Raw k6 threshold expressions'));
    const rawList = element('ul', 'evidence-thresholds');
    for (const threshold of observations) {
      const unit = { milliseconds: ' ms', ratio: ' (ratio)', count: '' }[threshold.unit];
      rawList.append(element('li', '', `${threshold.metric} ${threshold.expression}: ${labels[threshold.outcome]}${threshold.actualValue === undefined ? '' : ` · ${String(threshold.actualValue)}${unit}`}`));
    }
    raw.append(rawList);
    return raw;
  }

  function thresholdSummaryText(observations) {
    return ['passed', 'failed', 'not-assessed'].map(outcome =>
      `${count(observations.filter(threshold => threshold.outcome === outcome).length)} ${labels[outcome].toLowerCase()}`).join(' · ');
  }

  const responseIntervalMs = 5000;
  const maxResponseIntervals = 720;
  const responseNumber = new Intl.NumberFormat('en-GB', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

  function responseValue(value) {
    requireValue(typeof value === 'number' && Number.isFinite(value) && value >= 0);
    return responseNumber.format(value);
  }

  function approximatelyResponse(actual, expected) {
    return Number.isFinite(actual) && Number.isFinite(expected) &&
      Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
  }

  // Published records have already passed structural and semantic validation.
  // Guard chart construction as well: corrupt optional projection data must not
  // draw misleading measurements or hide the independently recorded assessment.
  function responseSeries(result) {
    const series = result?.metrics?.responseTimeSeries;
    if (series === undefined) return { state: 'missing' };
    try {
      const { workload, metrics } = result;
      const { intervals } = series;
      const nominalEnd = workload.durationMs + workload.gracefulStopMs;
      requireValue(series.metric === durationMetric && series.unit === 'milliseconds' &&
        series.origin === 'first-workload-response' && series.intervalMs === responseIntervalMs);
      requireValue(Number.isSafeInteger(workload.durationMs) && workload.durationMs > 0 &&
        Number.isSafeInteger(workload.gracefulStopMs) && workload.gracefulStopMs >= 0 &&
        Number.isSafeInteger(nominalEnd));
      requireValue(Array.isArray(intervals) && intervals.length > 0 &&
        intervals.length <= Math.min(maxResponseIntervals, Math.floor(nominalEnd / responseIntervalMs) + 1));
      requireValue(intervals[0].sampleCount > 0 && intervals[intervals.length - 1].sampleCount > 0);
      let samples = 0, mean = 0, minimum = Infinity, maximum = 0, maxMean = 0;

      intervals.forEach((interval, index) => {
        const { startMs, endMs, sampleCount, statistics } = interval;
        requireValue(startMs === index * responseIntervalMs && endMs === startMs + responseIntervalMs);
        requireValue(Number.isSafeInteger(sampleCount) && sampleCount >= 0 &&
          Number.isSafeInteger(samples + sampleCount));
        if (sampleCount === 0) {
          requireValue(statistics === null);
          return;
        }
        const { averageMs, minimumMs, maximumMs } = statistics;
        requireValue([averageMs, minimumMs, maximumMs].every(value => Number.isFinite(value) && value >= 0) &&
          minimumMs <= maximumMs &&
          (averageMs >= minimumMs || approximatelyResponse(averageMs, minimumMs)) &&
          (averageMs <= maximumMs || approximatelyResponse(averageMs, maximumMs)));
        samples += sampleCount;
        mean += (averageMs - mean) * (sampleCount / samples);
        minimum = Math.min(minimum, minimumMs);
        maximum = Math.max(maximum, maximumMs);
        maxMean = Math.max(maxMean, averageMs);
      });
      const trend = metrics.responseTime;
      requireValue(samples === trend.count && samples === metrics.requests.count &&
        approximatelyResponse(mean, trend.averageMs) &&
        approximatelyResponse(minimum, trend.minimumMs) && approximatelyResponse(maximum, trend.maximumMs));
      return {
        state: 'available', intervals, maxMean,
        endMs: Math.max(workload.durationMs, intervals[intervals.length - 1].endMs),
      };
    } catch {
      return { state: 'invalid' };
    }
  }

  function responseGraphMaximum(maximum) {
    // Four readable, zero-based divisions with space for the largest mean.
    const observed = Math.max(1, maximum);
    const desired = observed / 4 * 1.1;
    const magnitude = 10 ** Math.floor(Math.log10(desired));
    const step = [1, 2, 2.5, 5, 10].map(value => value * magnitude)
      .find(value => value >= desired);
    const rounded = step * 4;
    return Number.isFinite(rounded) && rounded >= observed ? rounded : observed;
  }

  function responseGraphContext(scenarios) {
    const byResult = new Map();
    let maximum = 0, endMs = 0;
    for (const { result } of scenarios) {
      if (!result?.metrics) continue;
      const series = responseSeries(result);
      byResult.set(result, series);
      if (series.state === 'available') {
        maximum = Math.max(maximum, series.maxMean);
        endMs = Math.max(endMs, series.endMs);
      }
    }
    // Common axes within this execution only; do not combine different runs,
    // origins, scopes or today's workload configuration.
    return { byResult, maximum: responseGraphMaximum(maximum), endMs };
  }

  function svgElement(tag, attributes) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    return node;
  }

  function responseChart(series, context, origin, title) {
    const figure = element('figure', 'evidence-response-figure');
    const graph = element('div', 'evidence-response-graph');
    graph.setAttribute('aria-hidden', 'true');
    const yAxis = element('div', 'evidence-response-y-axis');
    const xAxis = element('div', 'evidence-response-x-axis');
    const plot = element('div', 'evidence-response-plot');
    const grid = element('div', 'evidence-response-gridlines');
    for (let tick = 0; tick <= 4; tick++) {
      yAxis.append(element('span', '', metric(context.maximum * ((4 - tick) / 4))));
      xAxis.append(element('span', '', metric(context.endMs / 1000 * (tick / 4)) + (tick === 4 ? ' s' : '')));
      grid.append(element('span'));
    }

    const drawing = element('div', 'evidence-response-series');
    const svg = svgElement('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', focusable: 'false' });
    const lineClass = `evidence-response-line evidence-response-line-${origin}`;
    let segment = [];

    function flush() {
      if (segment.length > 1) {
        svg.append(svgElement('polyline', {
          class: lineClass, points: segment.map(point => `${point.x},${point.y}`).join(' '),
        }));
      } else if (segment.length === 1) {
        // A solitary recorded interval has no adjacent point to connect.
        const marker = element('span', 'evidence-response-point');
        marker.style.setProperty('left', `${segment[0].x}%`);
        marker.style.setProperty('top', `${segment[0].y}%`);
        drawing.append(marker);
      }
      segment = [];
    }

    for (const interval of series.intervals) {
      if (interval.sampleCount === 0) {
        flush();
        continue;
      }
      // Place each actual mean at its interval midpoint. Neither missing
      // windows nor unobserved trailing workload time acquire a data point.
      segment.push({
        x: ((interval.startMs + interval.endMs) / 2 / context.endMs * 100).toFixed(6),
        y: ((1 - interval.statistics.averageMs / context.maximum) * 100).toFixed(6),
      });
    }
    flush();
    drawing.prepend(svg);
    plot.append(grid, drawing);
    graph.append(yAxis, plot, xAxis);
    const source = origin === 'local' ? 'Local execution' : 'Continuous integration';
    figure.append(graph, element('figcaption', 'visually-hidden',
      `${title}, ${source}: recorded mean response time in milliseconds by five-second interval. Each point represents an observed interval; gaps contain no samples. Recorded values are available in the interval data table below.`));
    return figure;
  }

  function responseIntervalData(series, title) {
    const details = element('details', 'evidence-response-data');
    details.append(element('summary', '', 'View interval data'));
    // Build the native table only when requested, including in historical runs.
    let rendered = false;
    details.addEventListener('toggle', () => {
      if (!details.open || rendered) return;
      rendered = true;
      const container = element('div', 'evidence-response-table-container');
      container.setAttribute('role', 'region');
      container.setAttribute('aria-label', `${title} interval data table`);
      container.tabIndex = 0;
      const table = element('table', 'evidence-response-table');
      const caption = element('caption', 'visually-hidden', `${title} recorded five-second interval statistics (milliseconds)`);
      const header = element('thead');
      const heading = element('tr');
      for (const value of ['Interval', 'Samples', 'Mean (ms)', 'Min (ms)', 'Max (ms)']) {
        const cell = element('th', '', value);
        cell.setAttribute('scope', 'col');
        heading.append(cell);
      }
      header.append(heading);
      const body = element('tbody');
      for (const { startMs, endMs, sampleCount, statistics } of series.intervals) {
        const row = element('tr', 'evidence-response-interval');
        const interval = element('th', '', `${metric(startMs / 1000)}–${metric(endMs / 1000)} s`);
        interval.setAttribute('scope', 'row');
        row.append(interval, element('td', '', count(sampleCount)));
        for (const key of ['averageMs', 'minimumMs', 'maximumMs']) {
          row.append(element('td', '', statistics === null ? '—' : responseValue(statistics[key])));
        }
        body.append(row);
      }
      table.append(caption, header, body);
      container.append(table);
      details.append(element('p', 'evidence-response-table-note', 'Times rounded to two decimal places. — means no samples.'), container);
    });
    return details;
  }

  function responseTimeSection(entry, result, context, showHeading = true) {
    const section = element('div', 'evidence-performance-section evidence-response-times');
    const title = scenarioLabels[result.scenario] ?? result.scenario;
    const origin = entry.provenance.origin === 'local' ? 'local' : 'ci';
    section.dataset.executionId = entry.executionId;
    section.dataset.origin = origin;
    const series = context.byResult.get(result);
    if (showHeading) section.append(element('h5', '', 'Response times'));
    if (series.state === 'available') {
      section.append(element('p', 'evidence-metric-caption',
        'Mean response time (ms) in five-second intervals, from the first workload response.'));
      const legend = element('div', 'evidence-response-legend');
      const key = element('span', `evidence-response-key evidence-response-key-${origin}`);
      key.setAttribute('aria-hidden', 'true');
      legend.append(key, element('span', '', origin === 'local' ? 'Local execution' : 'Continuous integration'));
      section.append(legend, responseChart(series, context, origin, title));
    } else {
      section.append(element('p', 'evidence-metric-caption evidence-response-unavailable',
        series.state === 'missing'
          ? 'Response time intervals were not recorded for this execution.'
          : 'Response time intervals could not be displayed because the measurements are inconsistent.'));
    }

    // These are the independent workload-wide native metrics, not an
    // unweighted average of interval means or the highest interval mean.
    const trend = result.metrics.responseTime;
    const summary = element('dl', 'evidence-response-summary');
    for (const [label, value] of [['Average response time', trend.averageMs], ['Peak response time', trend.maximumMs]]) {
      const item = element('div');
      item.append(element('dt', '', label), element('dd', '', `${responseValue(value)} ms`));
      summary.append(item);
    }
    section.append(summary);
    if (series.state === 'available') section.append(responseIntervalData(series, title));
    return section;
  }

  function performanceScenarios(entry, target) {
    const grid = element('div', 'evidence-performance-grid');
    const scenarios = entry.result.scenarios.map(scenario => {
      const result = scenario.result;
      if (!result) return { scenario };
      return { scenario, result,
        p95: visualThreshold(result, durationMetric, p95Expression, 'milliseconds'),
        p99: visualThreshold(result, durationMetric, p99Expression, 'milliseconds'),
        requests: visualThreshold(result, requestMetric, requestExpression, 'count'),
      };
    });

    const responseGraphs = responseGraphContext(entry.result.scenarios);
    const latencyValues = [], requestValues = [];
    for (const { result, p95, p99, requests } of scenarios) {
      if (!result?.metrics) continue;
      const response = result.metrics.responseTime;
      latencyValues.push(response.medianMs, response.p95Ms, response.p99Ms);
      if (p95) latencyValues.push(p95.limit);
      if (p99) latencyValues.push(p99.limit);
      requestValues.push(result.metrics.requests.count);
      if (requests) requestValues.push(requests.limit);
    }
    const latencyScale = visualScale(latencyValues);
    const requestScale = visualScale(requestValues);
    for (const { scenario, result, p95, p99, requests: requestThreshold } of scenarios) {
      const panel = element('div', 'evidence-scenario');
      panel.append(element('h4', '', scenarioLabels[scenario.scenario] ?? scenario.scenario));
      if (!result) {
        panel.append(element('p', '', 'No workload result recorded.'));
      } else {
        panel.append(element('p', 'evidence-workload-description', `${labels[result.outcome]} · ${count(result.workload.virtualUsers)} VUs · ${metric(result.workload.durationMs / 1000)}s workload · ${metric(result.workload.thinkTimeMs / 1000)}s think time`));
        if (result.metrics) {
          const { responseTime, requests, checks } = result.metrics;
          panel.append(responseTimeSection(entry, result, responseGraphs));
          const latency = element('div', 'evidence-performance-section');
          latency.append(element('h5', '', 'Latency percentiles'),
            element('p', 'evidence-metric-caption', 'Lower is better. Dashed markers indicate configured limits.'),
            performanceMetric('p50 · Median', responseTime.medianMs, latencyScale, ' ms'),
            performanceMetric('p95', responseTime.p95Ms, latencyScale, ' ms', p95, 'Limit < '),
            performanceMetric('p99', responseTime.p99Ms, latencyScale, ' ms', p99, 'Limit < '),
            scaleCaption(latencyScale, ' ms'));
          panel.append(latency);

          const reliability = element('div', 'evidence-performance-section');
          const rate = element('p', 'evidence-throughput');
          rate.append(element('strong', '', metric(requests.ratePerSecond)),
            element('span', '', ' req/s'));
          reliability.append(element('h5', '', 'Throughput and reliability'), rate,
            performanceMetric('Workload requests', requests.count, requestScale, '', requestThreshold, 'Minimum: '),
            scaleCaption(requestScale, ''));
          const breakdown = element('dl', 'result-breakdown evidence-performance-breakdown');
          row(breakdown, 'Failed requests', count(requests.failedCount));
          row(breakdown, 'Response checks passed', count(checks.reduce((sum, check) => sum + check.passedCount, 0)));
          row(breakdown, 'Response checks failed', count(checks.reduce((sum, check) => sum + check.failedCount, 0)));
          reliability.append(breakdown);
          panel.append(reliability);
        } else {
          panel.append(element('p', 'evidence-metric-caption', 'No workload measurements recorded.'));
        }
        const thresholdSummary = element('div', 'evidence-threshold-summary');
        thresholdSummary.append(element('h5', '', 'Thresholds'),
          element('p', '', thresholdSummaryText(result.thresholds)));
        panel.append(thresholdSummary);
        panel.append(thresholdAssessments(result.thresholds));
      }
      grid.append(panel);
    }
    target.append(grid);
  }

  function animatePerformanceMetrics(cards) {
    if (typeof matchMedia !== 'function' || typeof IntersectionObserver !== 'function' ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tracks = cards.flatMap(card => [...card.querySelectorAll('.evidence-metric-track')])
      .filter(track => !track.dataset.metricMotion);
    if (!tracks.length) return;
    let observer;
    try {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.target.dataset.metricMotion !== 'pending') continue;
          entry.target.dataset.metricMotion = 'playing';
          observer.unobserve(entry.target);
        }
      }, { threshold: 0.2 });
      for (const track of tracks) {
        track.dataset.metricMotion = 'pending';
        observer.observe(track);
      }
    } catch {
      observer?.disconnect();
      for (const track of tracks) track.dataset.metricMotion = 'idle';
    }
  }

  function detailsFor(entry, card) {
    const result = entry.result;
    requireValue(result.capabilityId === capabilityId);
    const total = result.coverage.expected;
    const passed = result.outcomes.passed;
    const main = element('div', 'result-total');
    const counter = element('strong', 'evidence-result-count', `${count(passed)}/${count(total)}`);
    counter.dataset.passed = String(passed);
    counter.dataset.total = String(total);
    counter.setAttribute('aria-hidden', 'true');
    main.append(counter,
      element('span', 'visually-hidden', `${count(passed)} out of ${count(total)}`),
      element('span', '', result.kind === 'performance' ? 'Workloads passed / selected' : 'Passed / selected executions'));
    card.append(main, bar(passed, total));
    card.append(element('p', 'evidence-coverage', coverageLabel(result.coverage)));
    const list = element('dl', 'result-breakdown');
    for (const outcome of Object.keys(result.outcomes)) {
      requireValue(Object.hasOwn(labels, outcome));
      if (outcome !== 'passed' && (result.outcomes[outcome] !== 0 || outcome === 'failed')) {
        row(list, labels[outcome], count(result.outcomes[outcome]));
      }
    }
    if (result.coverage.completeness !== 'complete' || result.recordedResults !== result.coverage.expected) {
      row(list, 'Recorded results', count(result.recordedResults));
    }
    if (result.kind === 'functional') {
      row(list, 'Attempts', count(result.attempts));
      row(list, 'Retries', count(result.retries));
    } else {
      requireValue(result.kind === 'performance');
    }
    card.append(list);
    if (result.kind === 'performance') performanceScenarios(entry, card);
    const meta = element('div', 'result-evidence');
    meta.append(time(entry.finishedAt), element('span', '', `Execution: ${labels[entry.executionStatus]} · overall ${entry.executionCoverage.completeness}`));
    card.append(meta, provenance(entry));
  }

  function historyExceptions(entry) {
    const exceptions = [];
    if (entry.executionStatus !== 'completed') exceptions.push(labels[entry.executionStatus]);
    if (entry.result.coverage.completeness !== 'complete') {
      exceptions.push(`${labels[entry.result.coverage.completeness]} evidence`);
    } else if (entry.executionCoverage.completeness !== 'complete') {
      exceptions.push('Incomplete overall execution');
    }
    const other = Object.entries(entry.result.outcomes).filter(([outcome, value]) =>
      outcome !== 'passed' && outcome !== 'failed' && value > 0);
    // Expected failures are already explicit in the compact pass/fail summary.
    const remaining = other.filter(([outcome]) => outcome !== 'expected-failure');
    if (remaining.length) {
      const total = remaining.reduce((sum, [, value]) => sum + value, 0);
      exceptions.push(remaining.length === 1
        ? outcomeCount(remaining[0][0], total)
        : `${count(total)} other outcomes`);
    }
    return { exceptions, other: remaining };
  }

  function historicalPerformance(entry, body) {
    // Share axes only within this recorded execution, and defer preparing the
    // context until a workload's response-time disclosure is requested.
    let responseContext;
    for (const scenario of entry.result.scenarios) {
      const panel = element('div', 'evidence-history-workload');
      const title = scenarioLabels[scenario.scenario] ?? scenario.scenario;
      panel.append(element('h4', '', title));
      const result = scenario.result;
      if (!result) {
        panel.append(element('p', 'evidence-history-status', 'No workload result recorded.'));
        body.append(panel);
        continue;
      }

      const table = element('div', 'evidence-history-measurements');
      table.setAttribute('role', 'table');
      table.setAttribute('aria-label', `${title} recorded performance measurements`);
      const header = element('div', 'evidence-history-measurement-header');
      header.setAttribute('role', 'row');
      for (const title of ['Measurement', 'Recorded', 'Requirement']) {
        const cell = element('span', '', title);
        cell.setAttribute('role', 'columnheader');
        header.append(cell);
      }
      table.append(header);

      function measurement(title, recorded, requirement, outcome) {
        const item = element('div', 'evidence-history-measurement');
        item.setAttribute('role', 'row');
        const name = element('span', 'evidence-history-measurement-name', title);
        name.setAttribute('role', 'rowheader');
        const actual = element('strong', 'evidence-history-measurement-value', recorded);
        actual.setAttribute('role', 'cell');
        const expected = element('span', 'evidence-history-measurement-requirement');
        expected.setAttribute('role', 'cell');
        expected.append(element('span', 'evidence-history-requirement-label', 'Requirement: '),
          element('span', '', requirement));
        if (outcome) {
          requireValue(Object.hasOwn(labels, outcome));
          item.dataset.outcome = outcome;
          // Keep successful rows compact but explicitly identify exceptions.
          if (outcome !== 'passed') {
            expected.append(element('strong', 'evidence-history-threshold-state', labels[outcome]));
          }
        }
        item.append(name, actual, expected);
        table.append(item);
      }

      // Every comparison and measurement below is taken from this historical
      // workload, never the latest run or today's performance configuration.
      for (const threshold of result.thresholds) {
        const description = describeThreshold(threshold);
        const recorded = threshold.actualValue === undefined ? 'Not recorded'
          : thresholdDisplayValue(threshold.actualValue, threshold.unit);
        measurement(description?.title ?? 'Additional threshold', recorded,
          description?.requirement ?? `${threshold.metric} ${threshold.expression}`, threshold.outcome);
      }
      measurement('Throughput', result.metrics
        ? `${metric(result.metrics.requests.ratePerSecond)} req/s` : 'Not recorded', '—');
      panel.append(table,
        element('p', 'evidence-history-threshold-summary', `Thresholds: ${thresholdSummaryText(result.thresholds)}`),
        rawThresholdExpressions(result.thresholds));
      if (result.metrics) {
        // Keep the threshold observations visible and each workload graph
        // independently expandable. Render it once, only when requested.
        const response = element('details', 'evidence-history-response');
        const summary = element('summary', '', 'Response times');
        summary.setAttribute('aria-label', `Response times for ${title}`);
        response.append(summary);
        let rendered = false;
        response.addEventListener('toggle', () => {
          if (!response.open || rendered) return;
          rendered = true;
          responseContext ??= responseGraphContext(entry.result.scenarios);
          const content = element('div', 'evidence-history-response-content');
          content.append(element('p', 'evidence-workload-description',
            `${labels[result.outcome]} · ${count(result.workload.virtualUsers)} VUs · ${metric(result.workload.durationMs / 1000)}s workload · ${metric(result.workload.thinkTimeMs / 1000)}s think time`),
            responseTimeSection(entry, result, responseContext, false));
          response.append(content);
        });
        panel.append(response);
      }
      body.append(panel);
    }
  }

  function history(group) {
    const details = element('details', 'evidence-history');
    details.append(countedDisclosure('Execution history', group.executions.length, 'execution'));
    const list = element('ul', 'evidence-history-list');
    list.setAttribute('role', 'list');
    for (const entry of group.executions) {
      const item = element('li');
      const disclosure = element('details', 'evidence-history-entry');
      const summary = element('summary', 'evidence-history-summary');
      summary.append(time(entry.finishedAt),
        element('strong', 'evidence-history-outcome', shortOutcome(entry)));
      const { exceptions, other } = historyExceptions(entry);
      if (exceptions.length) {
        summary.append(element('span', 'evidence-history-exception', exceptions.join(' · ')));
      }
      const body = element('div', 'evidence-history-details');
      body.append(element('span', 'evidence-history-status',
        `${labels[entry.executionStatus]} · ${coverageLabel(entry.result.coverage)}`));
      if (entry.executionCoverage.completeness !== entry.result.coverage.completeness) {
        body.append(element('span', 'evidence-history-status',
          `Overall execution: ${coverageLabel(entry.executionCoverage)}`));
      }
      if (other.length) {
        body.append(element('span', 'evidence-history-status',
          other.map(([outcome, value]) => outcomeCount(outcome, value)).join(' · ')));
      }
      if (entry.result.kind === 'performance') historicalPerformance(entry, body);
      body.append(provenance(entry));
      disclosure.append(summary, body);
      item.append(disclosure);
      list.append(item);
    }
    details.append(list);
    return details;
  }

  function newerTimestamp(a, b) {
    const delta = Date.parse(a) - Date.parse(b);
    if (delta !== 0) return delta > 0;
    const af = /\.(\d+)Z$/.exec(a)?.[1] ?? '';
    const bf = /\.(\d+)Z$/.exec(b)?.[1] ?? '';
    const length = Math.max(af.length, bf.length);
    return af.padEnd(length, '0') > bf.padEnd(length, '0');
  }

  function freshness(mode, group, latest, card) {
    const key = `execution-evidence:v1:${mode}:${group.groupId}`;
    try {
      const previous = JSON.parse(localStorage.getItem(key) || 'null');
      const isNewer = previous && typeof previous.finishedAt === 'string' &&
        newerTimestamp(latest.finishedAt, previous.finishedAt);
      const fresh = Boolean(isNewer && previous.executionId !== latest.executionId);
      if (fresh) card.prepend(element('span', 'evidence-fresh', 'New since your last visit'));
      // A visit to an older snapshot must not move the remembered date back.
      if (!previous || !Number.isFinite(Date.parse(previous.finishedAt)) || isNewer) {
        localStorage.setItem(key, JSON.stringify({
          executionId: latest.executionId, finishedAt: latest.finishedAt,
        }));
      }
      return fresh;
    } catch {
      // Storage denial/private browsing does not prevent evidence rendering.
      return false;
    }
  }

  function renderGroup(group) {
    requireValue(/^[a-f0-9]{64}$/.test(group.groupId));
    requireValue(['local', 'github-actions'].includes(group.origin));
    requireValue(Array.isArray(group.executions) && group.executions.length > 0);
    const latest = group.executions[0];
    requireValue(latest.executionId === group.latestAttemptId);
    const complete = group.executions.find(entry => entry.executionId === group.lastCompleteId);
    requireValue(group.lastCompleteId === null || complete !== undefined);
    const shown = complete ?? latest;
    const card = element('article', 'result-card evidence-card');
    card.append(element('h3', '', `${sourceLabels[group.scope.source]} · ${group.origin === 'local' ? 'Local' : 'CI'}`),
      element('p', 'evidence-scope', scopeLabel(group.scope, shown.result)));
    selectionSummary(group.scope, shown.result, card);
    card.append(element('p', 'evidence-selection-label', complete ? 'Last complete execution' : 'Latest attempt · no complete execution'));
    if (shown !== latest) {
      const notice = element('aside', 'evidence-notice');
      notice.append(element('strong', '', 'Newer attempt did not complete the selected scope'),
        time(latest.finishedAt),
        element('span', '', `${labels[latest.executionStatus]} · ${shortOutcome(latest)}`),
        element('span', '', coverageLabel(latest.result.coverage)));
      card.append(notice);
    }
    detailsFor(shown, card);
    card.append(history(group));
    return { group, card, latest, shown, complete };
  }

  function animateCards(cards) {
    if (typeof initialiseResultAnimations === 'function') initialiseResultAnimations(cards);
    animatePerformanceMetrics(cards);
  }

  function executionLanes() {
    const lanes = [
      { id: 'local', label: 'Local execution', groups: [] },
      { id: 'ci', label: 'Continuous integration', groups: [] },
    ];
    if (['standalone-ui', 'combined-ui-api-database'].includes(capabilityId)) {
      lanes.push({ id: 'cloud', label: 'Cloud browser execution', groups: [] });
    }
    return lanes;
  }

  function fullEvidenceLabel() {
    return capabilityId === 'api-performance' ? 'full performance run' : 'full regression';
  }

  function fullGroup(lane) {
    const full = lane.groups.filter(item => item.group.scope.mode === 'full');
    requireValue(full.length <= 1);
    return full[0];
  }

  function sourceOverview(lane) {
    const button = element('button', 'result-card evidence-source-card');
    button.type = 'button';
    button.dataset.lane = lane.id;
    button.setAttribute('aria-controls', 'evidence-source-panel');
    button.append(element('span', 'evidence-source-title', lane.label));
    // The overview is navigation, not an assessment. Show the newest
    // recorded attempt across all scopes without mixing their outcomes.
    let latest;
    for (const item of lane.groups) {
      if (!latest || newerTimestamp(item.latest.finishedAt, latest.finishedAt)) latest = item.latest;
    }
    button.append(element('span', 'evidence-source-availability',
      latest ? 'Evidence available' : 'Awaiting evidence'));
    const metadata = element('span', 'evidence-source-metadata');
    metadata.append(element('span', 'evidence-source-date-label', 'Latest recorded execution'),
      latest ? time(latest.finishedAt) : element('span', 'evidence-source-date', 'Not recorded'));
    button.append(metadata);
    const freshFull = lane.groups.some(item => item.fresh && item.group.scope.mode === 'full');
    const freshTargeted = lane.groups.some(item => item.fresh && item.group.scope.mode === 'targeted');
    if (freshFull || freshTargeted) {
      const label = lane.id === 'cloud' ? 'New evidence'
        : freshFull && freshTargeted ? 'New full suite and targeted evidence'
          : freshFull ? 'New full suite evidence' : 'New targeted evidence';
      button.append(element('span', 'evidence-overview-new', label));
    }
    const action = element('span', 'evidence-source-action', 'View results');
    button.append(action);
    return { button, action };
  }

  function groupTitle(item) {
    const { group, shown } = item;
    if (shown.result.kind === 'performance') {
      return group.scope.scenarios.map(scenario => scenarioLabels[scenario] ?? scenario).join(', ');
    }
    const tests = shown.result.selection.logicalTests;
    if (group.scope.source === 'browserstack' || group.scope.testIds !== undefined) {
      return tests.length === 1 ? logicalTestTitle(tests[0]) : `${count(tests.length)} selected tests`;
    }
    return `Project-wide selection · ${count(tests.length)} test${tests.length === 1 ? '' : 's'}`;
  }

  function groupSearchTerms(item) {
    const { shown, group } = item;
    const terms = [groupTitle(item), scopeLabel(group.scope, shown.result),
      group.origin === 'local' ? 'Local' : 'CI GitHub Actions'];
    if (shown.result.kind === 'functional') {
      for (const test of shown.result.selection.logicalTests) {
        terms.push(logicalTestTitle(test), test.file);
      }
    }
    return terms.join(' ').toLowerCase();
  }

  function targetedList(lane, groups) {
    const container = element('div', 'evidence-targeted-list');
    const list = element('div', 'evidence-group-list');
    const matches = element('p', 'evidence-group-count');
    matches.setAttribute('role', 'status');
    const more = element('button', 'evidence-show-more', 'Show more');
    more.type = 'button';
    let limit = GROUP_PAGE_SIZE;
    let query = '';
    let expanded;
    const entries = groups.map(item => {
      const { group, shown, latest, complete } = item;
      const row = element('div', 'evidence-group-row');
      const toggle = element('button', 'evidence-group-toggle');
      toggle.type = 'button';
      const panel = element('div', 'evidence-group-panel');
      panel.id = `evidence-group-${group.groupId}`;
      panel.hidden = true;
      toggle.setAttribute('aria-controls', panel.id);
      toggle.setAttribute('aria-expanded', 'false');
      const info = element('span', 'evidence-group-info');
      info.append(element('strong', '', groupTitle(item)),
        element('span', 'evidence-group-scope', scopeLabel(group.scope, shown.result) +
          (lane.id === 'cloud' ? ` · ${group.origin === 'local' ? 'Local' : 'CI'}` : '')));
      const outcome = element('span', 'evidence-group-outcome');
      outcome.append(element('strong', '', shortOutcome(shown)),
        element('span', '', complete ? 'Last complete execution' : 'No complete execution'),
        time(shown.finishedAt));
      if (shown !== latest) {
        outcome.append(element('span', '', 'Newer incomplete attempt'));
      }
      if (item.fresh) info.append(element('span', 'evidence-overview-new', 'New evidence'));
      toggle.append(info, outcome, element('span', 'evidence-group-arrow', ''));
      row.append(toggle, panel);
      list.append(row);
      return { item, row, toggle, panel, terms: groupSearchTerms(item) };
    });

    function setExpanded(entry) {
      if (expanded) {
        expanded.toggle.setAttribute('aria-expanded', 'false');
        expanded.panel.hidden = true;
        expanded.panel.replaceChildren();
      }
      const next = expanded === entry ? undefined : entry;
      expanded = next;
      if (next) {
        next.toggle.setAttribute('aria-expanded', 'true');
        next.panel.hidden = false;
        next.panel.append(next.item.card);
        animateCards([next.item.card]);
      }
    }

    for (const entry of entries) {
      entry.toggle.addEventListener('click', () => setExpanded(entry));
    }

    function refresh() {
      const matching = entries.filter(entry => entry.terms.includes(query));
      const visible = new Set(matching.slice(0, limit));
      for (const entry of entries) {
        entry.row.hidden = !visible.has(entry);
        if (entry === expanded && entry.row.hidden) setExpanded(entry);
      }
      matches.textContent = matching.length
        ? `Showing ${count(visible.size)} of ${count(matching.length)} targeted scopes`
        : 'No matching targeted scopes';
      more.hidden = matching.length <= limit;
      more.textContent = `Show more (${count(Math.max(0, matching.length - limit))} remaining)`;
    }

    if (groups.length >= SEARCH_THRESHOLD) {
      container.append(searchControl('Search targeted executions', 'Search tests, projects or browsers',
        'evidence-test-search evidence-group-search', value => {
          query = value;
          limit = GROUP_PAGE_SIZE;
          refresh();
        }), matches);
    }
    more.addEventListener('click', () => {
      limit += GROUP_PAGE_SIZE;
      refresh();
    });
    container.append(list, more);
    refresh();
    if (entries.length === 1) setExpanded(entries[0]);
    return container;
  }

  function renderOverview(mode, groups) {
    const lanes = executionLanes();
    for (const group of groups) {
      const item = renderGroup(group);
      requireValue(group.scope.source === 'browserstack'
        ? group.scope.mode === 'targeted'
        : group.scope.source === (capabilityId === 'api-performance' ? 'k6' : 'playwright'));
      const lane = lanes.find(candidate => candidate.id === (group.scope.source === 'browserstack'
        ? 'cloud' : group.origin === 'local' ? 'local' : 'ci'));
      requireValue(lane);
      lane.groups.push(item);
    }

    for (const lane of lanes) {
      fullGroup(lane);
      for (const item of lane.groups) item.fresh = freshness(mode, item.group, item.latest, item.card);
    }

    const overview = element('div', `evidence-overview evidence-overview-${lanes.length}`);
    const panel = element('section', 'evidence-source-panel');
    panel.id = 'evidence-source-panel';
    const controls = lanes.map(lane => {
      const control = sourceOverview(lane);
      overview.append(control.button);
      return control;
    });
    let selected;

    function selectLane(lane) {
      if (selected === lane) return;
      selected = lane;
      lanes.forEach((candidate, index) => {
        controls[index].button.setAttribute('aria-pressed', String(candidate === lane));
        controls[index].action.textContent = candidate === lane ? 'Selected' : 'View results';
      });
      const heading = element('h3', 'evidence-group-heading', lane.label);
      panel.replaceChildren(heading);
      const detail = element('div', 'evidence-source-detail');
      const full = fullGroup(lane);
      const targeted = lane.groups.filter(item => item.group.scope.mode === 'targeted');
      const choices = [];
      let selectedScope;
      function selectScope(scope) {
        if (selectedScope === scope) return;
        selectedScope = scope;
        for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.scope === scope));
        detail.replaceChildren();
        if (!groups.length) {
          detail.append(element('p', 'evidence-empty-state', 'No selected execution evidence for this capability.'));
        } else if (scope === 'full') {
          if (full) {
            detail.append(full.card);
            animateCards([full.card]);
          } else {
            detail.append(element('p', 'evidence-empty-state', `No ${fullEvidenceLabel()} evidence recorded.`));
          }
        } else if (!targeted.length) {
          detail.append(element('p', 'evidence-empty-state', 'No targeted execution evidence recorded.'));
        } else {
          detail.append(targetedList(lane, targeted));
        }
      }

      if (lane.id !== 'cloud') {
        const scopeControls = element('div', 'evidence-scope-controls');
        for (const [scope, label] of [['full', 'Full suite evidence'], ['targeted', 'Targeted execution evidence']]) {
          const choice = element('button', 'evidence-scope-choice', label);
          choice.type = 'button';
          choice.dataset.scope = scope;
          choice.addEventListener('click', () => selectScope(scope));
          scopeControls.append(choice);
          choices.push(choice);
        }
        panel.append(scopeControls);
      } else {
        panel.append(element('p', 'evidence-cloud-scope', 'Targeted execution evidence'));
      }
      panel.append(detail);
      selectScope(lane.id === 'cloud' ? 'targeted' : full || !targeted.length ? 'full' : 'targeted');
    }

    controls.forEach(({ button }, index) => button.addEventListener('click', () => selectLane(lanes[index])));
    content.replaceChildren(overview, panel);
    // Prefer a complete CI baseline, then a complete local baseline, then
    // any recorded evidence. Do not select an empty lane over real evidence.
    selectLane(lanes.find(lane => lane.id === 'ci' && fullGroup(lane)?.complete) ??
      lanes.find(lane => fullGroup(lane)?.complete) ??
      lanes.find(lane => lane.groups.length) ?? lanes[0]);
  }

  async function load() {
    const response = await fetch('../execution-evidence/dashboard.json', { cache: 'no-store' });
    if (response.status === 404) {
      status.textContent = 'No standardised execution evidence available. Historical records are available below.';
      return;
    }
    if (!response.ok) throw new Error('Dashboard unavailable');
    const dashboard = await response.json();
    requireValue(dashboard.dashboardVersion === 1);
    requireValue(['local-preview', 'published'].includes(dashboard.mode));
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    requireValue(dashboard.mode !== 'local-preview' || local);
    requireValue(Array.isArray(dashboard.capabilities));
    const capability = dashboard.capabilities.find(entry => entry.capabilityId === capabilityId);
    requireValue(capability && Array.isArray(capability.groups));
    const generated = time(dashboard.generatedAt);
    const modeLabel = dashboard.mode === 'local-preview' ? 'Local preview — not published' : 'Published evidence';
    status.replaceChildren(element('strong', 'evidence-mode', modeLabel),
      document.createTextNode(' · Snapshot generated '), generated);
    renderOverview(dashboard.mode, capability.groups);
    // Historical static results remain accessible, even after dynamic evidence
    // appears. Never silently substitute them for missing current coverage.
    if (capability.groups.length) archive.open = false;
  }

  load().catch(() => {
    content.replaceChildren();
    status.textContent = 'Standardised execution evidence could not be loaded. Historical records are available below.';
    archive.open = true;
  });
})();
