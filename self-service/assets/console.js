(function () {
  'use strict';
  const model = globalThis.SelfServiceConsoleModel;
  const byId = id => document.getElementById(id);
  const el = {
    mode: byId('console-mode'), notice: byId('console-notice'),
    category: byId('execution-category'), browserField: byId('browser-field'),
    browser: byId('execution-browser'), optionField: byId('option-field'),
    optionLabel: byId('option-label'), option: byId('execution-option'),
    description: byId('selection-description'), scope: byId('selection-scope'),
    confirmation: byId('confirmation'), confirmationText: byId('confirmation-text'),
    confirm: byId('confirm-execution'), cancel: byId('cancel-confirmation'),
    selectionActions: byId('selection-actions'), review: byId('review-execution'),
    recover: byId('recover-submission'), feedback: byId('selection-feedback'),
    refresh: byId('refresh-status'), statusSelection: byId('status-selection'),
    statusValue: byId('status-value'), statusDescription: byId('status-description'),
    statusActivity: byId('status-activity'), statusUpdates: byId('status-updates'),
    statusTime: byId('status-time'), completionTime: byId('completion-time'), publication: byId('publication-status'),
    publicationActivity: byId('publication-activity'), publicationDescription: byId('publication-description'),
    workflow: byId('workflow-link'), evidence: byId('evidence-link'), headlines: byId('publication-headlines'),
    readiness: byId('release-readiness'), readinessHeadline: byId('readiness-headline'),
    readinessLabel: byId('readiness-label'), readinessDescription: byId('readiness-description'),
    readinessFreshness: byId('readiness-freshness'),
    daily: byId('daily-limit'), cloud: byId('cloud-limit'),
    capacity: byId('capacity-description'), history: byId('execution-history'),
    empty: byId('history-empty'), historyTable: byId('history-table'), statusHeading: byId('status-heading'),
  };
  const pendingStorageKey = 'self-service-pending-v1';
  // This tab remembers only that a result was previously displayed, never
  // its link, counts or authority. Every reload still verifies publication.
  const publishedStorageKey = 'self-service-published-v1';
  const publishedIds = new Set();
  const dateFormat = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  // Evidence pages use UTC; render recorded request and finish times in
  // the same zone so they can be compared even during daylight saving.
  const recordedDateFormat = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC',
  });
  const recordedDate = timestamp => recordedDateFormat.format(new Date(timestamp));
  // Keep the timezone available for precise comparisons without adding it
  // to otherwise compact, visible timestamps.
  function setRecordedTime(node, label, timestamp) {
    const text = label + ' ' + recordedDate(timestamp);
    setText(node, text);
    node.setAttribute('title', text + ' UTC');
  }
  let categories = [], mode = '', reservations = [], limits = null;
  let selectedId = null, detail = null, pending = null;
  let submitting = false, refreshing = false, confirming = false, available = false, statusFresh = false;
  let feedback = '', storageError = false;
  let historySignature = '';
  let historyActions = [];
  let previousStatus = null;
  let refreshAfterSelection = false;
  let refreshSettled = null;
  let headlineSignature = '';

  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function setLink(node, url) {
    node.hidden = !url;
    if (url) node.setAttribute('href', url);
    else node.removeAttribute('href');
  }
  function showNotice(text) { setText(el.notice, text); el.notice.hidden = !text; }
  function fill(select, choices, preserve = true) {
    const previous = select.value;
    select.replaceChildren(...choices.map(choice => {
      const option = document.createElement('option');
      option.value = choice.id;
      option.textContent = choice.label;
      return option;
    }));
    if (preserve && choices.some(choice => choice.id === previous)) select.value = previous;
  }
  const category = () => categories.find(item => item.id === el.category.value);
  function selectedOption() {
    const group = category();
    if (!group) return null;
    return group.options.length === 1 ? group.options[0] :
      group.options.find(item => item.id === el.option.value) || null;
  }
  function updateSelection(reset = false) {
    const group = category();
    if (!group) return;
    const cloud = group.id === 'browserstack';
    el.browserField.hidden = !cloud;
    el.optionField.hidden = group.options.length === 1;
    if (cloud) {
      fill(el.browser, [...new Set(group.options.map(option => option.browser))].map(browser => ({ id: browser, label: browser })), !reset);
    }
    setText(el.optionLabel, cloud ? 'Scenario' : 'Browser coverage');
    fill(el.option, group.options.filter(option => !cloud || option.browser === el.browser.value)
      .map(option => ({ id: option.id, label: cloud ? option.scenario : option.label })), !reset);
    setText(el.description, group.description);
    setText(el.scope, selectedOption()?.scope || '');
    confirming = false;
    feedback = '';
    renderControls();
  }

  function renderControls() {
    const option = selectedOption();
    const reason = !available ? 'Execution availability could not be verified.' :
      option ? model.blocked(limits, option.request) : '';
    const frozen = submitting || !!pending || confirming || !categories.length || storageError;
    el.category.disabled = frozen;
    el.browser.disabled = frozen;
    el.option.disabled = frozen;
    el.confirmation.hidden = !confirming;
    el.selectionActions.hidden = confirming;
    el.review.hidden = !!pending;
    el.review.disabled = frozen || !!reason || !option;
    el.confirm.disabled = submitting || !!reason || !option;
    el.cancel.disabled = submitting;
    el.recover.hidden = !pending;
    el.recover.disabled = submitting || !categories.length || storageError;
    setText(el.recover, submitting ? 'Submitting…' : 'Check submission');
    el.refresh.disabled = submitting || !categories.length;
    setText(el.feedback, storageError ? 'Submission recovery storage is unavailable. Reload the page before starting another execution.' :
      submitting ? 'Sending the confirmed execution request.' :
      pending ? 'A submission is awaiting confirmation. Check the same submission before choosing another execution.' :
        (available && reason ? reason : feedback || reason));
  }

  async function api(path, submission) {
    const response = await fetch(path, {
      method: submission === undefined ? 'GET' : 'POST',
      credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: submission === undefined ? { Accept: 'application/json' } : {
        Accept: 'application/json', 'Content-Type': 'application/json', 'X-Self-Service-Request': '1',
      },
      body: submission === undefined ? undefined : JSON.stringify(submission),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) throw Error('Request unavailable');
    return response.json();
  }

  function restorePending() {
    try {
      const saved = sessionStorage.getItem(pendingStorageKey);
      if (!saved) return;
      const value = JSON.parse(saved);
      if (!model.validPending(value, categories)) throw Error('Unrecognised saved submission');
      pending = value;
      // Keep the selected scope visible during a lost-response recovery.
      const group = categories.find(item => item.options.some(option => JSON.stringify(option.request) === JSON.stringify(value.request)));
      el.category.value = group.id;
      updateSelection(true);
      const option = group.options.find(item => JSON.stringify(item.request) === JSON.stringify(value.request));
      if (group.id === 'browserstack') {
        el.browser.value = option.browser;
        updateSelection();
      }
      el.option.value = option.id;
      setText(el.scope, option.scope);
    } catch {
      storageError = true;
    }
  }

  function restorePublishedIds() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(publishedStorageKey) || '[]');
      if (Array.isArray(saved)) {
        for (const id of saved.slice(-10)) {
          if (typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) publishedIds.add(id);
        }
      }
    } catch {
      // Presentation history is optional; it must not block submissions.
    }
  }

  function rememberPublished(id) {
    if (publishedIds.has(id)) return;
    publishedIds.add(id);
    if (publishedIds.size > 10) publishedIds.delete(publishedIds.values().next().value);
    try {
      sessionStorage.setItem(publishedStorageKey, JSON.stringify([...publishedIds]));
    } catch {
      // The current page can still remember the observed publication.
    }
  }

  function renderHeadlines(observation) {
    const groups = model.headlines(observation, mode);
    el.headlines.hidden = !groups.length;
    const signature = JSON.stringify(groups);
    if (headlineSignature === signature) return;
    headlineSignature = signature;
    el.headlines.replaceChildren(...groups.map(group => {
      const section = document.createElement('div');
      section.className = 'console-headline-group';
      if (group.label) {
        const heading = document.createElement('h4');
        heading.textContent = group.label;
        section.append(heading);
      }
      const grid = document.createElement('dl');
      grid.className = 'console-headline-grid';
      for (const metric of group.metrics) {
        const item = document.createElement('div');
        const label = document.createElement('dt');
        label.textContent = metric.label;
        const value = document.createElement('dd');
        value.textContent = metric.value;
        item.append(label, value);
        grid.append(item);
      }
      section.append(grid);
      return section;
    }));
  }

  function renderStatus() {
    const row = submitting ? null : detail?.reservation?.id === selectedId ? detail.reservation :
      reservations.find(item => item.id === selectedId);
    const view = submitting ? {
      label: 'Submitting',
      description: 'Sending the approved request and waiting for confirmation.',
    } : pending && !row ? {
      label: 'Submission unconfirmed',
      description: 'Check the same submission to recover its recorded status.',
    } : model.status(row, mode);
    const observation = row && detail?.reservation?.id === row.id ? detail.publication : null;
    if (row && model.evidenceLink(observation, mode)) rememberPublished(row.id);
    const activity = model.activity(row, submitting, statusFresh);
    const selection = submitting || (pending && !row) ? model.executionLabel(categories, pending.request) :
      row ? model.executionLabel(categories, row.request) : 'No execution selected';

    setText(el.statusSelection, selection);
    setText(el.statusValue, view.label);
    setText(el.statusDescription, view.description);
    el.statusActivity.hidden = !activity.working;
    el.statusUpdates.hidden = !activity.updates;
    setText(el.statusUpdates, activity.updates);
    previousStatus = model.completionFeedback(previousStatus, row, submitting, statusFresh);
    const completion = String(!!previousStatus?.animate);
    if (el.statusValue.dataset.completionFeedback !== completion) el.statusValue.dataset.completionFeedback = completion;
    el.statusTime.hidden = !row;
    if (row) setRecordedTime(el.statusTime, 'Requested at', row.reservedAt);
    else {
      setText(el.statusTime, '');
      el.statusTime.removeAttribute('title');
    }
    const finish = model.recordedFinish(row, observation, mode);
    el.completionTime.hidden = !finish;
    if (finish) setRecordedTime(el.completionTime, finish.label, finish.at);
    else {
      setText(el.completionTime, '');
      el.completionTime.removeAttribute('title');
    }
    const publication = submitting || (pending && !row) ? {
      label: 'Waiting for the execution request to be confirmed.', description: '', working: false,
    } : model.publication(row, observation, mode, statusFresh, Date.now(), publishedIds.has(row?.id));
    setText(el.publication, publication.label);
    el.publicationActivity.hidden = !publication.working;
    el.publicationDescription.hidden = !publication.description;
    setText(el.publicationDescription, publication.description);
    setLink(el.workflow, model.workflowLink(row, mode));
    setLink(el.evidence, model.evidenceLink(observation, mode));
    renderHeadlines(observation);
    const readiness = model.readiness(row, observation, mode);
    el.readiness.hidden = !readiness;
    if (readiness) {
      el.readinessHeadline.dataset.readiness = readiness.status;
      setText(el.readinessLabel, readiness.label);
      setText(el.readinessDescription, readiness.description);
      setText(el.readinessFreshness, readiness.freshness);
    } else {
      delete el.readinessHeadline.dataset.readiness;
      setText(el.readinessLabel, '');
      setText(el.readinessDescription, '');
      setText(el.readinessFreshness, '');
    }
    setText(el.daily, limits ? `${limits.usedToday} / ${limits.daily}` : '—');
    setText(el.cloud, limits ? `${limits.browserStackUsedToday} / ${limits.browserStackDaily}` : '—');
    setText(el.capacity, 'One self-service execution at a time. Daily allowances reset at ' + model.allowanceReset() + '.' +
      (limits?.nextReservationAt && Date.parse(limits.nextReservationAt) > Date.now() ?
        ' Next dispatch after ' + dateFormat.format(new Date(limits.nextReservationAt)) + '.' : ''));
  }

  function renderHistory() {
    el.empty.hidden = reservations.length > 0;
    el.historyTable.hidden = reservations.length === 0;
    setText(el.empty, 'No self-service executions recorded yet.');
    const signature = JSON.stringify(reservations);
    let focused = null;
    if (signature !== historySignature) {
      focused = document.activeElement?.dataset?.id;
      historyActions = [];
      el.history.replaceChildren(...reservations.map(row => {
        const item = document.createElement('tr');
        item.setAttribute('role', 'row');
        const name = document.createElement('th');
        name.setAttribute('scope', 'row');
        name.setAttribute('role', 'rowheader');
        name.className = 'history-name';
        const label = model.executionLabel(categories, row.request);
        name.setAttribute('aria-label', label);
        if (!label.includes(' · ')) name.textContent = label;
        else {
          const line = document.createElement('span');
          line.className = 'console-history-label';
          label.split(' · ').forEach((part, index) => {
            const phrase = document.createElement('span');
            phrase.className = 'console-history-label-part';
            if (index) {
              const separator = document.createElement('span');
              separator.className = 'console-history-label-separator';
              separator.setAttribute('aria-hidden', 'true');
              separator.textContent = '·';
              phrase.append(separator);
            }
            const text = document.createElement('span');
            text.textContent = part;
            phrase.append(text);
            line.append(phrase);
          });
          name.append(line);
        }
        const date = document.createElement('td');
        date.setAttribute('role', 'cell');
        date.className = 'history-date';
        date.textContent = recordedDate(row.reservedAt);
        date.setAttribute('title', 'Requested at ' + date.textContent + ' UTC');
        const state = document.createElement('td');
        state.setAttribute('role', 'cell');
        state.className = 'history-state';
        state.textContent = model.status(row).label;
        const actionCell = document.createElement('td');
        actionCell.setAttribute('role', 'cell');
        actionCell.className = 'history-details';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'history-action';
        button.dataset.id = row.id;
        button.textContent = 'View status';
        button.setAttribute('aria-label', 'View status for ' + label + ', requested ' + date.textContent);
        const marker = document.createElement('span');
        marker.className = 'history-current';
        marker.textContent = 'Viewing status';
        marker.setAttribute('aria-current', 'true');
        actionCell.append(button, marker);
        historyActions.push({ button, marker });
        item.append(name, date, state, actionCell);
        return item;
      }));
      historySignature = signature;
    }
    for (const { button, marker } of historyActions) {
      const current = button.dataset.id === selectedId;
      button.hidden = current;
      button.disabled = submitting;
      marker.hidden = !current;
      if (focused === button.dataset.id && !current && !button.disabled) button.focus();
    }
  }

  function render() {
    renderControls();
    renderStatus();
    renderHistory();
  }

  async function refresh() {
    if (refreshing || submitting || !categories.length) return;
    refreshing = true;
    // Read-only polling must not change the appearance of the controls.
    // A manual refresh coalesces with a pending read; mutations wait for it.
    let resolveRefresh;
    refreshSettled = new Promise(resolve => { resolveRefresh = resolve; });
    try {
      let listing = await api('/api/executions');
      const active = listing.reservations.find(row => row.active);
      if (!selectedId || !listing.reservations.some(row => row.id === selectedId)) selectedId = active?.id || listing.reservations[0]?.id || null;
      // Always observe the active run even when inspecting an older selection.
      const selectedAtStart = selectedId;
      const activeDetail = active ? await api('/api/executions/' + active.id) : null;
      const nextDetail = selectedAtStart === active?.id ? activeDetail :
        selectedAtStart ? await api('/api/executions/' + selectedAtStart) : null;
      if (activeDetail) listing = await api('/api/executions');
      reservations = listing.reservations;
      limits = listing.limits;
      if (selectedId === selectedAtStart) detail = nextDetail;
      available = true;
      statusFresh = true;
      showNotice(mode === 'preview' ? 'Local demonstration — no workflows are dispatched or evidence published.' : '');
    } catch {
      available = false;
      statusFresh = false;
      showNotice('Execution status could not be refreshed. The last verified status may be out of date. Try again or reload the console if your session has expired.');
    } finally {
      refreshing = false;
      refreshSettled = null;
      resolveRefresh();
      render();
      if (refreshAfterSelection) {
        refreshAfterSelection = false;
        void refresh();
      }
    }
  }

  async function submit() {
    if (submitting || !pending || storageError) return;
    const pendingRead = refreshSettled;
    submitting = true;
    confirming = false;
    feedback = '';
    render();
    try {
      if (pendingRead) await pendingRead;
      const result = await api('/api/executions', pending);
      if (result.kind === 'reserved' || result.kind === 'existing') {
        selectedId = result.reservation.id;
        detail = { reservation: result.reservation, publication: null };
        statusFresh = true;
        reservations = [result.reservation, ...reservations.filter(row => row.id !== selectedId)].slice(0, 10);
        // Clear only after the server returns its durable association.
        sessionStorage.removeItem(pendingStorageKey);
        pending = null;
        feedback = 'Execution request recorded.';
      } else if (result.kind === 'denied' && Object.hasOwn(model.denied, result.reason)) {
        feedback = model.denied[result.reason];
        if (result.reason !== 'unavailable') {
          sessionStorage.removeItem(pendingStorageKey);
          pending = null;
        }
      } else throw Error('Unknown submission response');
    } catch {
      feedback = model.denied.unavailable;
    } finally {
      submitting = false;
      available = false; // Never use stale limits after a mutation.
      render();
      await refresh();
    }
  }

  el.category.addEventListener('change', () => updateSelection(true));
  el.browser.addEventListener('change', () => updateSelection());
  el.option.addEventListener('change', () => {
    setText(el.scope, selectedOption()?.scope || '');
    feedback = '';
    renderControls();
  });
  el.review.addEventListener('click', () => {
    const option = selectedOption();
    if (!option || el.review.disabled) return;
    confirming = true;
    setText(el.confirmationText, model.executionLabel(categories, option.request) + '. ' +
      (mode === 'preview' ? 'This will simulate an execution locally.' : 'This will start the approved GitHub Actions workflow.'));
    renderControls();
    el.confirm.focus();
  });
  el.cancel.addEventListener('click', () => {
    confirming = false;
    renderControls();
    el.review.focus();
  });
  el.confirm.addEventListener('click', () => {
    const option = selectedOption();
    if (!confirming || el.confirm.disabled || !option || pending) return;
    try {
      // Persist the exact request before any network mutation. Replays use
      // this original UUID after a lost response or reload, never a new one.
      const submission = { key: crypto.randomUUID(), request: option.request };
      sessionStorage.setItem(pendingStorageKey, JSON.stringify(submission));
      pending = submission;
    } catch {
      storageError = true;
      confirming = false;
      renderControls();
      return;
    }
    void submit();
  });
  el.recover.addEventListener('click', () => void submit());
  el.refresh.addEventListener('click', () => void refresh());
  el.history.addEventListener('click', event => {
    const button = event.target.closest('button[data-id]');
    if (!button || button.hidden || button.disabled || submitting || selectedId === button.dataset.id ||
        !reservations.some(row => row.id === button.dataset.id)) return;
    selectedId = button.dataset.id;
    detail = null;
    render();
    // If an automatic observation is in flight, refresh the newly selected
    // record as soon as it settles. Viewing history never submits a request.
    if (refreshing) refreshAfterSelection = true;
    else void refresh();
    el.statusHeading.focus({ preventScroll: true });
    el.statusHeading.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  });

  async function initialise() {
    try {
      const catalogue = await api('/api/catalogue');
      categories = catalogue.categories;
      mode = catalogue.mode;
      if (!['live', 'preview'].includes(mode) || !Array.isArray(categories) || !categories.length) throw Error('Catalogue unavailable');
      setText(el.mode, mode === 'preview' ? 'Local demonstration · simulated execution' : '');
      el.mode.hidden = mode !== 'preview';
      fill(el.category, categories, false);
      updateSelection(true);
      restorePending();
      restorePublishedIds();
      await refresh();
      setInterval(() => { if (!document.hidden) void refresh(); }, 15_000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
      // A browser back/forward cache restoration may not reload the script.
      globalThis.addEventListener('pageshow', event => { if (event.persisted) void refresh(); });
    } catch {
      categories = [];
      available = false;
      showNotice('The execution console is unavailable. Reload to try again or renew your authenticated session.');
      renderControls();
    }
  }
  void initialise();
})();
