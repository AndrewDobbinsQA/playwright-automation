// Read the published dashboard projection only; never request raw history or
// infer comparisons from the independently rendered capability results.
(() => {
  'use strict';

  const root = document.querySelector('[data-execution-trends]');
  if (!root) return;
  const status = root.querySelector('.trend-status');
  const filters = root.querySelector('.trend-filters');
  const content = root.querySelector('.trend-content');
  const capability = root.querySelector('#trend-capability');
  const environment = root.querySelector('#trend-environment');
  const scope = root.querySelector('#trend-scope');
  const workload = root.querySelector('#trend-workload');
  const workloadLabel = root.querySelector('#trend-workload-label');
  const capabilities = {
    'standalone-ui': 'Standalone UI',
    'standalone-api': 'Standalone API',
    'standalone-database': 'Standalone database',
    'combined-ui-api': 'Combined UI/API',
    'combined-ui-api-database': 'Combined UI/API/database',
    'api-performance': 'API performance',
    'full-regression': 'Full regression',
  };
  const environments = {
    ci: 'Continuous integration',
    local: 'Local execution',
    'cloud-ci': 'Cloud browser execution · CI',
    'cloud-local': 'Cloud browser execution · Local',
  };
  const scenarios = { 'catalogue-browsing': 'Catalogue browsing', 'product-details': 'Product details' };
  const projects = {
    chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit', api: 'REST API',
    database: 'Database', 'combined-chromium': 'Chromium', 'combined-firefox': 'Firefox',
    'combined-webkit': 'WebKit', 'browserstack-chrome-windows': 'Chrome / Windows 11',
    'browserstack-edge-windows': 'Edge / Windows 11', 'browserstack-firefox-windows': 'Firefox / Windows 11',
  };
  const cloudScenarios = { homepage: 'Homepage', 'customer-profile-persistence': 'Customer profile persistence',
    'customer-profile-integrity': 'Customer profile integrity' };
  const charcoal = 'var(--colour-charcoal)';
  const muted = 'var(--colour-muted)';
  const outcomes = [
    ['passed', 'Passed'],
    ['expected-failure', 'Verified expected failures'],
    ['failed', 'Failed'],
    ['flaky', 'Flaky'],
    ['unexpected-pass', 'Unexpected passes'],
    ['skipped', 'Skipped'],
    ['timed-out', 'Timed out'],
    ['interrupted', 'Interrupted'],
  ];
  const performanceOutcomes = [outcomes[0], outcomes[2], ['not-assessed', 'Not assessed']];
  const observationPageSize = 5;
  const chartPageSize = 10;
  const motionDuration = 2500;
  let stopMotion = () => {};
  const labels = { complete: 'Complete', partial: 'Partial', missing: 'Missing', completed: 'Completed',
    'failed-to-start': 'Failed to start', interrupted: 'Interrupted', cancelled: 'Cancelled' };
  const formatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
  const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const params = new URLSearchParams(location.search);
  let groups = [];

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined) element.textContent = String(value);
    return element;
  }

  function requireValue(condition) {
    if (!condition) throw new Error('Invalid trend projection');
  }

  const count = value => Number.isSafeInteger(value) && value >= 0;
  const measurement = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
  const recordId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.exec(value)?.[0] === value;
  const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const format = value => value === null ? 'Not assessed' : formatter.format(value);

  function timestamp(value) {
    requireValue(typeof value === 'string' && value.endsWith('Z') && Number.isFinite(Date.parse(value)));
    return Date.parse(value);
  }

  function time(value) {
    timestamp(value);
    const element = node('time', '', date.format(new Date(value)));
    element.dateTime = value;
    return element;
  }

  function validateCounts(value, definitions, expected, complete) {
    if (value === null) {
      requireValue(!complete);
      return;
    }
    requireValue(value && Object.keys(value).length === definitions.length);
    requireValue(definitions.every(([id]) => count(value[id])));
    const total = definitions.reduce((sum, [id]) => sum + value[id], 0);
    requireValue(complete ? total === expected : total <= expected);
  }

  function validateMetrics(metrics) {
    if (metrics === null) return;
    const { responseTime, requests, requestFailureRatio, responseChecks } = metrics;
    requireValue(responseTime && requests && responseChecks &&
      ['averageMs', 'medianMs', 'p95Ms', 'p99Ms', 'maximumMs'].every(key => measurement(responseTime[key])) &&
      count(requests.count) && count(requests.failedCount) && requests.failedCount <= requests.count &&
      measurement(requests.ratePerSecond) && count(responseChecks.passedCount) && count(responseChecks.failedCount));
    for (const ratio of [requestFailureRatio, responseChecks.passRatio]) {
      requireValue(ratio === null || (measurement(ratio) && ratio <= 1));
    }
  }

  function validateObservation(observation, group) {
    requireValue(observation && observation.provenance?.origin === group.origin &&
      typeof observation.eligibleForTrend === 'boolean' && timestamp(observation.startedAt) <= timestamp(observation.finishedAt) &&
      ['completed', 'failed-to-start', 'interrupted', 'cancelled'].includes(observation.executionStatus));
    for (const revision of [observation.provenance.framework, observation.provenance.application]) {
      requireValue(revision && ['clean', 'dirty', 'unknown'].includes(revision.workingTreeState) &&
        (typeof revision.commitSha === 'string' && /^[a-f0-9]{40}$/.test(revision.commitSha) ||
          revision.commitSha === null && revision.workingTreeState === 'unknown'));
    }
    if (group.kind === 'regression') {
      requireValue(uuid(observation.regressionId) && ['complete', 'partial', 'missing'].includes(observation.completeness));
      requireValue(!observation.eligibleForTrend || (observation.executionStatus === 'completed' && observation.completeness === 'complete'));
      for (const [component, definitions, expected] of [
        [observation.functional, outcomes, group.selectedFunctionalExecutions],
        [observation.performance, performanceOutcomes, group.selectedPerformanceWorkloads],
      ]) {
        requireValue(uuid(component.executionId));
        validateCounts(component.recordedOutcomes, definitions, expected, false);
        validateCounts(component.trendOutcomes, definitions, expected, observation.eligibleForTrend);
        requireValue(observation.eligibleForTrend === (component.trendOutcomes !== null));
      }
      return;
    }
    requireValue(recordId(observation.executionId) && (observation.regressionId === undefined || (uuid(observation.regressionId) && uuid(observation.executionId))) &&
      ['complete', 'partial', 'missing'].includes(observation.capabilityCoverage?.completeness));
    requireValue(!observation.eligibleForTrend || (observation.executionStatus === 'completed' &&
      observation.capabilityCoverage.completeness === 'complete' && observation.executionCoverage?.completeness === 'complete'));
    if (group.kind === 'functional') {
      validateCounts(observation.recordedOutcomes, outcomes, group.selectedExecutions, false);
      validateCounts(observation.trendOutcomes, outcomes, group.selectedExecutions, observation.eligibleForTrend);
      requireValue(observation.eligibleForTrend === (observation.trendOutcomes !== null));
      return;
    }
    requireValue(Array.isArray(observation.workloads) && observation.workloads.length === group.performanceSelection.length);
    for (const selection of group.performanceSelection) {
      const matches = observation.workloads.filter(item => item.scenario === selection.scenario);
      requireValue(matches.length === 1);
      const item = matches[0];
      validateMetrics(item.recordedMetrics);
      validateMetrics(item.trendMetrics);
      requireValue(observation.eligibleForTrend === (item.trendMetrics !== null));
      requireValue(item.trendMetrics === null ? item.trendOutcome === null : ['passed', 'failed'].includes(item.trendOutcome));
      requireValue(Array.isArray(item.thresholdAssessments) &&
        item.thresholdAssessments.length === selection.thresholds.length);
      for (const [index, threshold] of item.thresholdAssessments.entries()) {
        const definition = selection.thresholds[index];
        requireValue(threshold.metric === definition.metric && threshold.expression === definition.expression &&
          threshold.unit === definition.unit && [null, 'passed', 'failed', 'not-assessed'].includes(threshold.outcome) &&
          (threshold.actualValue === null || measurement(threshold.actualValue)));
      }
    }
  }

  function validateProjection(projection) {
    requireValue(projection.trendProjectionVersion === 1);
    const seen = new Set();
    const result = [];
    for (const [key, kind] of [['functional', 'functional'], ['performance', 'performance'], ['fullRegressions', 'regression']]) {
      requireValue(Array.isArray(projection[key]));
      for (const entry of projection[key]) {
        const group = { ...entry, kind, capabilityId: kind === 'regression' ? 'full-regression' : entry.capabilityId };
        requireValue(digest(group.groupId) && digest(group.comparisonId) && !seen.has(group.groupId) &&
          ['local', 'github-actions'].includes(group.origin) && has(capabilities, group.capabilityId) &&
          Array.isArray(group.observations) && group.observations.length > 0 && count(group.completeObservations));
        seen.add(group.groupId);
        if (kind === 'regression') {
          requireValue(count(group.selectedFunctionalExecutions) && group.selectedFunctionalExecutions > 0 &&
            count(group.selectedPerformanceWorkloads) && group.selectedPerformanceWorkloads > 0);
        } else {
          requireValue(count(group.selectedExecutions) && group.selectedExecutions > 0 &&
            ['full', 'targeted'].includes(group.scope?.mode));
          requireValue(kind === 'performance' ? group.capabilityId === 'api-performance' && group.scope.source === 'k6'
            : !['api-performance', 'full-regression'].includes(group.capabilityId) && ['playwright', 'browserstack'].includes(group.scope.source));
          if (group.scope.source === 'browserstack') {
            requireValue(group.scope.mode === 'targeted' && has(projects, group.scope.project) && has(cloudScenarios, group.scope.scenario));
          }
          if (kind === 'performance') {
            requireValue(Array.isArray(group.performanceSelection) && group.performanceSelection.length === group.selectedExecutions &&
              new Set(group.performanceSelection.map(item => item.scenario)).size === group.performanceSelection.length);
            for (const item of group.performanceSelection) {
              requireValue(has(scenarios, item.scenario) && Array.isArray(item.thresholds) &&
                count(item.workload?.virtualUsers) && measurement(item.workload?.durationMs) && measurement(item.workload?.thinkTimeMs));
            }
          }
        }
        const identities = new Set();
        let previous = -Infinity;
        for (const observation of group.observations) {
          validateObservation(observation, group);
          const id = observation.executionId ?? observation.regressionId;
          requireValue(!identities.has(id) && timestamp(observation.finishedAt) >= previous);
          identities.add(id);
          previous = timestamp(observation.finishedAt);
        }
        requireValue(group.completeObservations === group.observations.filter(item => item.eligibleForTrend).length);
        result.push(group);
      }
    }
    return result;
  }

  function lane(group) {
    const origin = group.origin === 'local' ? 'local' : 'ci';
    return group.scope?.source === 'browserstack' ? 'cloud-' + origin : origin;
  }

  function scopeLabel(group, compact = false) {
    if (group.kind === 'regression') return (compact ? '' : 'Full regression · ') +
      `${group.selectedFunctionalExecutions} executions + ${group.selectedPerformanceWorkloads} workloads`;
    if (group.scope.mode === 'full') return `Full suite · ${group.selectedExecutions} ${group.kind === 'performance' ? 'workloads' : 'executions'}`;
    if (group.scope.source === 'browserstack') return `${cloudScenarios[group.scope.scenario]} · ${projects[group.scope.project]}`;
    if (group.kind === 'performance') return 'Targeted · ' + group.performanceSelection.map(item => scenarios[item.scenario]).join(', ');
    return `Targeted · ${(group.scope.projects ?? []).map(project => projects[project] ?? project).join(', ')} · ${group.selectedExecutions} executions`;
  }

  function options(select, choices, preferred) {
    select.replaceChildren();
    for (const [value, label] of choices) {
      const option = node('option', '', label);
      option.value = value;
      select.append(option);
    }
    if (!choices.length) {
      const option = node('option', '', 'No recorded scope');
      option.value = '';
      select.append(option);
    }
    select.disabled = !choices.length;
    select.value = choices.some(([value]) => value === preferred) ? preferred : choices[0]?.[0] ?? '';
  }

  function svgNode(tag, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  }

  // Equally spaced chronological execution positions, not elapsed-time
  // interpolation. Null observations break line segments and remain visible.
  function chart(title, entries, series, max, stacked, motionTargets) {
    const figure = node('figure', 'trend-chart');
    figure.append(node('h4', '', title));
    const key = node('div', 'trend-chart-key');
    const plot = node('div', 'trend-plot');
    const axis = node('div', 'trend-y-axis');
    const stage = node('div', 'trend-chart-stage');
    const svgAttributes = { viewBox: '0 0 1000 180', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' };
    const svg = svgNode('svg', { ...svgAttributes, class: 'trend-chart-gridlines' });
    const drawing = node('div', `trend-chart-series trend-chart-series-${stacked ? 'bars' : 'lines'}`);
    const seriesSvg = svgNode('svg', svgAttributes);
    for (const item of series) {
      const part = node('span', 'trend-key-item');
      let swatch;
      if (stacked) {
        swatch = node('span', 'trend-key-swatch');
        swatch.setAttribute('data-trend-outcome', item.id);
        swatch.setAttribute('aria-hidden', 'true');
      } else {
        swatch = svgNode('svg', { class: 'trend-key-swatch', viewBox: '0 0 48 20', 'aria-hidden': 'true', focusable: 'false' });
        swatch.append(svgNode('line', { x1: 0, x2: 48, y1: 10, y2: 10, stroke: item.colour,
          'stroke-width': 2, 'stroke-dasharray': item.legendDash ?? item.dash ?? 'none', 'vector-effect': 'non-scaling-stroke' }));
      }
      part.append(swatch, node('span', '', item.label));
      key.append(part);
    }
    figure.append(key);
    const divisions = stacked && max < 4 ? max : 4;
    for (let i = 0; i <= divisions; i++) {
      axis.append(node('span', '', format(max * (divisions - i) / divisions)));
      svg.append(svgNode('line', { x1: 0, x2: 1000, y1: i * 180 / divisions, y2: i * 180 / divisions,
        stroke: 'var(--colour-divider)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }));
    }
    const step = 1000 / entries.length;
    const x = index => step * (index + 0.5);
    const y = value => 180 - 180 * value / max;
    if (stacked) {
      entries.forEach((entry, index) => {
        if (!entry.eligibleForTrend) return;
        let bottom = 0;
        const width = Math.min(step * 0.64, 100);
        for (const item of series) {
          const value = item.read(entry);
          if (value === null || value === 0) continue;
          // Percentages retain the exact stack geometry while CSS paints the
          // legend and bar at the same physical hatch angle and spacing.
          const segment = node('div', 'trend-bar-segment');
          segment.setAttribute('data-trend-outcome', item.id);
          segment.setAttribute('style', `left: ${(x(index) - width / 2) / 10}%; width: ${width / 10}%; bottom: ${100 * bottom / max}%; height: ${100 * value / max}%`);
          drawing.append(segment);
          bottom += value;
        }
      });
    } else {
      for (const item of series) {
        let segment = [];
        function flush() {
          if (segment.length > 1) seriesSvg.append(svgNode('polyline', { points: segment.join(' '),
            fill: 'none', stroke: item.colour, 'stroke-width': 2, 'stroke-dasharray': item.dash ?? 'none',
            'vector-effect': 'non-scaling-stroke' }));
          segment = [];
        }
        entries.forEach((entry, index) => {
          const value = entry.eligibleForTrend ? item.read(entry) : null;
          if (value === null) { flush(); return; }
          segment.push(`${x(index)},${y(value)}`);
          // Preserve isolated complete observations on either side of a gap
          // without creating an artificial connecting trend.
          seriesSvg.append(svgNode('line', { x1: x(index) - 0.1, x2: x(index) + 0.1,
            y1: y(value), y2: y(value), stroke: item.colour, 'stroke-width': 5,
            'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
        });
        flush();
      }
    }
    entries.forEach((entry, index) => {
      if (entry.eligibleForTrend) return;
      svg.append(svgNode('line', { class: 'trend-gap', x1: x(index), x2: x(index), y1: 0, y2: 180 }));
    });
    const chronology = node('div', 'trend-x-axis');
    chronology.append(node('span', '', shortDate.format(new Date(entries[0].finishedAt))));
    if (entries.length > 1) chronology.append(node('span', '', shortDate.format(new Date(entries.at(-1).finishedAt))));
    if (stacked) drawing.setAttribute('aria-hidden', 'true');
    else drawing.append(seriesSvg);
    stage.append(svg, drawing);
    motionTargets.set(stage, { drawing });
    plot.append(axis, stage, chronology);
    figure.append(plot, node('figcaption', 'trend-note', 'Executions in chronological order. Exact values are listed below.'));
    return figure;
  }

  function countChart(title, group, entries, definitions, expected, read, motionTargets) {
    const series = definitions.filter(([id]) => group.observations.some(entry => (read(entry)?.[id] ?? 0) > 0))
      .map(([id, label]) => ({ id, label, read: entry => read(entry)?.[id] ?? null }));
    // Integer axis intervals, even for small selected inventories.
    return chart(title, entries, series, expected < 4 ? expected : Math.ceil(expected / 4) * 4, true, motionTargets);
  }

  function outcomeParts(values, definitions) {
    if (values === null) return ['No recorded outcomes'];
    const parts = definitions.filter(([id]) => values[id] > 0)
      .map(([id, label]) => `${format(values[id])} ${label.toLowerCase()}`);
    return parts.length ? parts : ['No recorded outcomes'];
  }

  // Keep outcome/measurement phrases intact. Decorative separators occupy
  // the gap between phrases on the same line, never the start of a new line.
  function resultLine(parts, prefix = '') {
    const line = node('div', 'trend-result-line');
    parts.forEach((part, index) => {
      const item = node('span', 'trend-result-part');
      if (index) {
        const separator = node('span', 'trend-result-separator', ' · ');
        separator.setAttribute('aria-hidden', 'true');
        item.append(separator);
      }
      item.append(document.createTextNode((index ? '' : prefix) + part));
      line.append(item);
    });
    return line;
  }

  function metricTile(grid, motionTargets, label, value, suffix = '') {
    const tile = node('div', 'trend-metric');
    const numeric = typeof value === 'number';
    const finalText = numeric ? format(value) + suffix : value;
    const counter = node('strong', '', finalText);
    tile.append(counter);
    if (numeric) {
      // Assistive technology receives the recorded value, not the transient
      // animated count. Dates and unavailable values remain static.
      counter.setAttribute('aria-hidden', 'true');
      tile.append(node('span', 'visually-hidden', finalText));
      if (value > 0) motionTargets.set(tile, { counter, value, suffix, finalText });
    }
    tile.append(node('span', 'trend-metric-label', label));
    grid.append(tile);
  }

  // Keep final values visible until a viewport animation actually starts.
  // The observer targets the stationary plot/metric rather than a clipped
  // series. Selection changes and reduced motion restore the final state.
  function animateTrendPanel(targets) {
    if (!targets.size || typeof matchMedia !== 'function' ||
        typeof IntersectionObserver !== 'function' || typeof requestAnimationFrame !== 'function') return () => {};
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.matches) return () => {};

    const active = new Map(targets);
    let observer;

    function disconnect() {
      observer?.disconnect();
      preference.removeEventListener?.('change', motionChanged);
    }

    function finish(target) {
      const animation = active.get(target);
      if (!animation) return;
      active.delete(target);
      if (animation.counter) {
        if (animation.frame !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(animation.frame);
        animation.counter.textContent = animation.finalText;
      } else {
        animation.drawing.setAttribute('data-trend-motion', 'complete');
        if (animation.finish) {
          animation.drawing.removeEventListener('animationend', animation.finish);
          animation.drawing.removeEventListener('animationcancel', animation.finish);
        }
      }
      observer?.unobserve(target);
      if (!active.size) disconnect();
    }

    function stop() {
      for (const target of active.keys()) finish(target);
    }

    function motionChanged(event) {
      if (event.matches) stop();
    }

    function start(target, animation) {
      if (animation.started) return;
      if (preference.matches) { finish(target); return; }
      animation.started = true;
      observer.unobserve(target);
      if (animation.counter) {
        animation.counter.textContent = '0' + animation.suffix;
        let startTime;
        function frame(timestamp) {
          if (!active.has(target)) return;
          startTime ??= timestamp;
          const progress = Math.min((timestamp - startTime) / motionDuration, 1);
          if (preference.matches || progress >= 1) { finish(target); return; }
          const eased = 1 - Math.pow(1 - progress, 3);
          const current = animation.value * eased;
          animation.counter.textContent = format(Number.isInteger(animation.value) ? Math.floor(current) : current) + animation.suffix;
          animation.frame = requestAnimationFrame(frame);
        }
        animation.frame = requestAnimationFrame(frame);
      } else {
        animation.finish = () => finish(target);
        animation.drawing.addEventListener('animationend', animation.finish);
        animation.drawing.addEventListener('animationcancel', animation.finish);
        animation.drawing.setAttribute('data-trend-motion', 'playing');
      }
    }

    try {
      observer = new IntersectionObserver(entries => {
        try {
          for (const entry of entries) {
            const animation = active.get(entry.target);
            if (entry.isIntersecting && animation) start(entry.target, animation);
          }
        } catch {
          stop();
        }
      }, { threshold: 0.2 });
      preference.addEventListener?.('change', motionChanged);
      for (const target of active.keys()) observer.observe(target);
    } catch {
      stop();
    }
    return stop;
  }

  function recordLink(group, entry) {
    const link = node('a', 'trend-record-link', 'View execution');
    if (group.kind === 'regression') {
      link.textContent = 'View regression';
      link.href = `full-regression.html?record=${entry.regressionId}#evidence-heading`;
    } else if (entry.regressionId) {
      link.href = `capabilities/${group.capabilityId}.html?regression=${entry.regressionId}&execution=${entry.executionId}#evidence-heading`;
    } else {
      link.href = `capabilities/${group.capabilityId}.html?record=${entry.executionId}#evidence-heading`;
    }
    link.setAttribute('aria-label', `${link.textContent} recorded ${date.format(new Date(entry.finishedAt))}`);
    return link;
  }

  function selectedWorkload(entry) {
    return entry.workloads.find(item => item.scenario === workload.value);
  }

  function observationTable(group) {
    const table = node('table', 'trend-table');
    table.setAttribute('role', 'table');
    table.append(node('caption', '', 'Recorded observations · latest first'));
    const head = node('thead');
    head.setAttribute('role', 'rowgroup');
    const header = node('tr');
    header.setAttribute('role', 'row');
    for (const text of ['Recorded at', 'Recorded results', 'Execution']) {
      const th = node('th', '', text);
      th.scope = 'col';
      th.setAttribute('role', 'columnheader');
      header.append(th);
    }
    head.append(header);
    const body = node('tbody');
    body.setAttribute('role', 'rowgroup');
    const observations = [...group.observations].reverse();
    const wrapper = node('div', 'trend-observations');
    const pagination = node('div', 'trend-pagination');
    const range = node('span');
    range.setAttribute('role', 'status');
    const actions = node('div', 'trend-pagination-actions');
    const previous = node('button', 'trend-page-button', 'Previous');
    const next = node('button', 'trend-page-button', 'Next');
    previous.type = next.type = 'button';
    previous.setAttribute('aria-label', 'Previous observations');
    next.setAttribute('aria-label', 'Next observations');
    actions.append(previous, next);
    pagination.append(range, actions);
    let page = 0;
    function renderPage() {
      body.replaceChildren();
      const start = page * observationPageSize;
      const end = Math.min(start + observationPageSize, observations.length);
      for (const entry of observations.slice(start, end)) {
        const row = node('tr');
        row.setAttribute('role', 'row');
        const dateCell = node('td', 'trend-observation-date');
        dateCell.append(time(entry.finishedAt));
        const resultCell = node('td', 'trend-observation-results');
        const actionCell = node('td', 'trend-observation-action');
        const completeness = entry.completeness ?? entry.capabilityCoverage.completeness;
        const item = group.kind === 'performance' ? selectedWorkload(entry) : null;
        const completeLabel = item ? `Complete · ${item.trendOutcome === 'passed' ? 'Passed' : 'Failed'}` : 'Complete observation';
        dateCell.append(node('div', entry.eligibleForTrend ? 'trend-meta' : 'trend-observation-gap',
          entry.eligibleForTrend ? completeLabel : `Gap · ${labels[entry.executionStatus]} · ${labels[completeness]} evidence`));
        if (group.kind === 'functional') {
          resultCell.append(resultLine(outcomeParts(entry.recordedOutcomes, outcomes)));
        } else if (group.kind === 'regression') {
          resultCell.append(resultLine(outcomeParts(entry.functional.recordedOutcomes, outcomes), 'Functional: '),
            resultLine(outcomeParts(entry.performance.recordedOutcomes, performanceOutcomes), 'Performance: '));
        } else {
          const metrics = item.recordedMetrics;
          resultCell.append(resultLine(metrics ? [
            `Average ${format(metrics.responseTime.averageMs)} ms`, `p95 ${format(metrics.responseTime.p95Ms)} ms`,
            `p99 ${format(metrics.responseTime.p99Ms)} ms`, `${format(metrics.requests.ratePerSecond)} req/s`,
          ] : ['Measurements unavailable']));
        }
        actionCell.append(recordLink(group, entry));
        for (const cell of [dateCell, resultCell, actionCell]) cell.setAttribute('role', 'cell');
        row.append(dateCell, resultCell, actionCell);
        body.append(row);
      }
      range.textContent = `Showing ${start + 1}–${end} of ${observations.length} observations`;
      previous.disabled = page === 0;
      next.disabled = end === observations.length;
    }
    previous.addEventListener('click', () => {
      if (page > 0) { page--; renderPage(); if (previous.disabled) next.focus(); }
    });
    next.addEventListener('click', () => {
      if ((page + 1) * observationPageSize < observations.length) {
        page++; renderPage(); if (next.disabled) previous.focus();
      }
    });
    renderPage();
    table.append(head, body);
    wrapper.append(table);
    if (observations.length > observationPageSize) wrapper.append(pagination);
    return wrapper;
  }

  function chartsFor(group, entries, motionTargets) {
    if (group.kind === 'functional') {
      return countChart('Functional outcomes by execution', group, entries, outcomes, group.selectedExecutions, entry => entry.trendOutcomes, motionTargets);
    }
    if (group.kind === 'regression') {
      const grid = node('div', 'trend-chart-grid');
      grid.append(countChart('Functional outcomes', group, entries, outcomes, group.selectedFunctionalExecutions, entry => entry.functional.trendOutcomes, motionTargets),
        countChart('Performance workload outcomes', group, entries, performanceOutcomes, group.selectedPerformanceWorkloads, entry => entry.performance.trendOutcomes, motionTargets));
      return grid;
    }
    // Use the entire comparable series for axis ranges, including when
    // browsing older windows, so changes in scale cannot disguise trends.
    const series = [
      ['Average', charcoal, 'averageMs', 'none'],
      // Fit three complete dashes in the 24px legend swatch without
      // changing the established dash pattern in the plotted series.
      ['p95', muted, 'p95Ms', '7 4', '6 3'],
      ['p99', charcoal, 'p99Ms', '2 4'],
    ].map(([label, colour, key, dash, legendDash]) => ({ label, colour, dash, legendDash, read: entry => selectedWorkload(entry).trendMetrics?.responseTime[key] ?? null }));
    const throughput = [{ label: 'Requests per second', colour: charcoal,
      read: entry => selectedWorkload(entry).trendMetrics?.requests.ratePerSecond ?? null }];
    const max = values => Math.max(4, Math.ceil(Math.max(0, ...values) / 4) * 4);
    const grid = node('div', 'trend-chart-grid');
    grid.append(chart('Response latency (ms)', entries, series, max(group.observations.flatMap(entry => series.map(item => item.read(entry) ?? 0))), false, motionTargets),
      chart('Throughput (req/s)', entries, throughput, max(group.observations.map(entry => throughput[0].read(entry) ?? 0)), false, motionTargets));
    return grid;
  }

  function chartWindow(group, motionTargets) {
    const wrapper = node('div', 'trend-chart-window');
    const total = group.observations.length;
    const controls = node('div', 'trend-pagination trend-chart-pagination');
    const range = node('span');
    range.setAttribute('role', 'status');
    const actions = node('div', 'trend-pagination-actions');
    const older = node('button', 'trend-page-button', 'Older');
    const newer = node('button', 'trend-page-button', 'Newer');
    older.type = newer.type = 'button';
    older.setAttribute('aria-label', 'Older chart observations');
    newer.setAttribute('aria-label', 'Newer chart observations');
    actions.append(older, newer);
    controls.append(range, actions);
    const charts = node('div', 'trend-chart-window-content');
    let page = 0;
    function renderWindow(targets) {
      const end = total - page * chartPageSize;
      const start = Math.max(0, end - chartPageSize);
      const entries = group.observations.slice(start, end);
      charts.replaceChildren();
      const complete = entries.filter(entry => entry.eligibleForTrend).length;
      if (complete < 2) charts.append(node('p', 'trend-note', complete === 1
        ? 'Only one complete observation in this chart window.'
        : 'No complete observations in this chart window.'));
      charts.append(chartsFor(group, entries, targets));
      range.textContent = `Chart observations ${start + 1}–${end} of ${total}`;
      older.disabled = start === 0;
      newer.disabled = page === 0;
    }
    function move(delta, button, other) {
      if (button.disabled) return;
      page += delta;
      stopMotion();
      stopMotion = () => {};
      // Navigation changes only the plots; the records table and global
      // summary remain intact. Subsequent windows display their final values.
      renderWindow(new Map());
      if (button.disabled) other.focus();
    }
    older.addEventListener('click', () => move(1, older, newer));
    newer.addEventListener('click', () => move(-1, newer, older));
    if (total > chartPageSize) wrapper.append(controls);
    wrapper.append(charts);
    renderWindow(motionTargets);
    return wrapper;
  }

  function render() {
    stopMotion();
    stopMotion = () => {};
    content.replaceChildren();
    const group = groups.find(item => item.groupId === scope.value);
    if (!group) {
      workloadLabel.hidden = true;
      content.append(node('p', 'trend-note', 'No comparable execution evidence recorded for this capability and environment.'));
      return;
    }
    const motionTargets = new Map();
    const panel = node('article', 'trend-panel');
    panel.append(node('h3', '', capabilities[group.capabilityId]),
      node('p', 'trend-meta', environments[lane(group)] + ' · ' + scopeLabel(group)));
    const metrics = node('div', 'trend-metrics');
    const latestComplete = [...group.observations].reverse().find(entry => entry.eligibleForTrend);
    metricTile(metrics, motionTargets, 'Complete observations', group.completeObservations, '/' + format(group.observations.length));
    metricTile(metrics, motionTargets, 'Evidence gaps', group.observations.length - group.completeObservations);
    if (group.kind === 'functional') {
      metricTile(metrics, motionTargets, 'Passed / selected · latest complete',
        latestComplete ? latestComplete.trendOutcomes.passed : 'Not recorded', '/' + format(group.selectedExecutions));
    } else {
      metricTile(metrics, motionTargets, 'Latest complete observation', latestComplete ? shortDate.format(new Date(latestComplete.finishedAt)) : 'None');
    }
    panel.append(metrics);
    const hasTrend = group.completeObservations >= 2;
    if (!hasTrend) panel.append(node('p', 'trend-note',
      group.completeObservations === 1 ? 'Only one complete observation is available. A trend cannot yet be established.' :
        'No complete observations are available. Recorded partial evidence remains below.'));
    if (hasTrend && group.observations.some(entry => !entry.eligibleForTrend)) {
      panel.append(node('p', 'trend-note', 'Dashed vertical markers indicate incomplete or missing observations. No values are interpolated across gaps.'));
    }
    if (group.kind === 'performance') {
      const selection = group.performanceSelection.find(item => item.scenario === workload.value);
      panel.append(node('h4', '', scenarios[selection.scenario]),
        node('p', 'trend-note', `${selection.workload.virtualUsers} VUs · ${selection.workload.durationMs / 1000}s workload · ${selection.workload.thinkTimeMs / 1000}s think time`));
    }
    if (hasTrend) panel.append(chartWindow(group, motionTargets));
    if (group.kind === 'performance') {
      if (latestComplete) {
        const item = selectedWorkload(latestComplete);
        const reliability = node('div', 'trend-metrics');
        const ratioValue = ratio => ratio === null ? 'Not assessed' : ratio * 100;
        metricTile(reliability, motionTargets, 'Latest request failure rate', ratioValue(item.trendMetrics.requestFailureRatio), '%');
        metricTile(reliability, motionTargets, 'Latest response check pass rate', ratioValue(item.trendMetrics.responseChecks.passRatio), '%');
        metricTile(reliability, motionTargets, 'Latest thresholds passed',
          item.thresholdAssessments.filter(threshold => threshold.outcome === 'passed').length, '/' + format(item.thresholdAssessments.length));
        panel.append(reliability);
      }
    }
    panel.append(observationTable(group));
    content.append(panel);
    // A single complete observation is recorded evidence, not a trend.
    if (hasTrend) stopMotion = animateTrendPanel(motionTargets);
  }

  function selectScope() {
    const group = groups.find(item => item.groupId === scope.value);
    const performance = group?.kind === 'performance';
    workloadLabel.hidden = !performance;
    if (performance) options(workload, group.performanceSelection.map(item => [item.scenario, scenarios[item.scenario]]), workload.value);
    render();
  }

  function selectEnvironment() {
    const available = groups.filter(group => group.capabilityId === capability.value && lane(group) === environment.value)
      .sort((a, b) => (a.scope?.mode === 'full' ? 0 : 1) - (b.scope?.mode === 'full' ? 0 : 1) ||
        b.completeObservations - a.completeObservations || a.groupId.localeCompare(b.groupId));
    const names = available.map(group => scopeLabel(group, true));
    options(scope, available.map((group, index) => [group.groupId,
      names.filter(name => name === names[index]).length > 1 ? names[index] + ' · Set ' + group.comparisonId.slice(0, 8) : names[index]]), scope.value);
    selectScope();
  }

  function selectCapability(preferred) {
    const available = groups.filter(group => group.capabilityId === capability.value);
    const choices = Object.entries(environments).filter(([value]) =>
      value === 'ci' || value === 'local' || available.some(group => lane(group) === value));
    const defaultLane = choices.find(([value]) => available.some(group => lane(group) === value))?.[0] ?? 'ci';
    options(environment, choices, preferred ?? defaultLane);
    selectEnvironment();
  }

  async function load() {
    const response = await fetch('execution-evidence/dashboard.json', { cache: 'no-store' });
    if (response.status === 404) { status.textContent = 'No standardised execution trend evidence available.'; return; }
    requireValue(response.ok);
    const dashboard = await response.json();
    requireValue(dashboard.dashboardVersion === 1 && ['published', 'local-preview'].includes(dashboard.mode));
    requireValue(dashboard.mode !== 'local-preview' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
    if (dashboard.trends === undefined) { status.textContent = 'This snapshot does not contain execution trends.'; return; }
    groups = validateProjection(dashboard.trends);
    status.replaceChildren(node('strong', '', dashboard.mode === 'published' ? 'Published evidence' : 'Local preview — not published'),
      document.createTextNode(' · Snapshot generated '), time(dashboard.generatedAt));
    options(capability, Object.entries(capabilities), params.get('capability') ?? 'standalone-ui');
    filters.hidden = false;
    capability.addEventListener('change', () => selectCapability(environment.value));
    environment.addEventListener('change', selectEnvironment);
    scope.addEventListener('change', selectScope);
    workload.addEventListener('change', render);
    selectCapability(params.get('environment'));
  }

  load().catch(() => {
    filters.hidden = true;
    content.replaceChildren();
    status.textContent = 'Execution trend evidence could not be loaded.';
  });
})();
