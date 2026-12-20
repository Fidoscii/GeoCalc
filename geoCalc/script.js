(() => {
  'use strict';

  const TEXT = window.GeoCalc.translations;
  const calculations = window.GeoCalc.calculations;
  const animations = window.GeoCalc.animations;
  const { calculateForward, calculateInverse } = calculations.surveying;
  const { calculateMatrixProduct } = calculations.matrix;
  const { applyHelmert, fitHelmert } = calculations.helmert;
  const {
    calculateTrigonometryValues,
    calculateUnitCircleGeometry,
    convertAngleToDegrees,
    normalizeAngle
  } = calculations.trigonometry;
  const { createSurveyingAnimation } = animations.surveying;
  const { createMatrixAnimation } = animations.matrix;
  const { createTransformationAnimation, currentPointAtStage } = animations.transformation;
  const { createUnitCircleAnimation } = animations.unitCircle;

  let language = 'en';
  let theme = 'light';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const byId = (id) => document.getElementById(id);
  const messages = new Map();
  const resultState = { survey: { first: null, second: null }, matrix: null, transform: null, trig: null };
  const motionPreference = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => !!(motionPreference && motionPreference.matches);

  const t = (key, variables = {}) => String(
    (TEXT[language] && TEXT[language][key]) || TEXT.en[key] || key
  ).replace(/\{(\w+)\}/g, (_, name) => variables[name] ?? '');
  const num = (value) => Number(value);

  function readRequiredNumber(input, field) {
    const rawValue = String(input?.value ?? '');
    if (input?.validity?.badInput) {
      throw Object.assign(new Error('msg-input-nonnumeric'), { variables: { field } });
    }
    if (rawValue.trim() === '') {
      throw Object.assign(new Error('msg-input-required'), { variables: { field } });
    }

    const value = Number(rawValue);
    if (Number.isNaN(value)) {
      throw Object.assign(new Error('msg-input-nonnumeric'), { variables: { field } });
    }
    if (!Number.isFinite(value)) {
      throw Object.assign(new Error('msg-input-invalid'), { variables: { field } });
    }
    return value;
  }

  function fmt(value, digits = 6) {
    if (!Number.isFinite(value)) return '—';
    if (Object.is(value, -0) || Math.abs(value) < 0.5 * 10 ** -digits) value = 0;
    return Number(value.toFixed(digits)).toString();
  }

  const fmtAngle = (value, unit) => `${fmt(value, 6)} ${unit === 'grad' ? 'gon' : '°'}`;
  const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);

  function setMessage(id, key, variables = {}, isError = false) {
    messages.set(id, { key, variables, isError });
    const element = byId(id);
    if (!element) return;
    element.textContent = key ? t(key, variables) : '';
    element.classList.toggle('is-error', !!isError);
    element.classList.toggle('is-success', !!key && !isError);
  }

  function renderMessages() {
    messages.forEach((message, id) => setMessage(id, message.key, message.variables, message.isError));
  }

  function applyLanguage(nextLanguage, persist = true) {
    language = nextLanguage === 'tr' ? 'tr' : 'en';
    document.documentElement.lang = language;
    $$('[data-i18n]').forEach((element) => { element.textContent = t(element.dataset.i18n); });
    $$('[data-i18n-aria]').forEach((element) => element.setAttribute('aria-label', t(element.dataset.i18nAria)));
    $$('[data-i18n-title]').forEach((element) => { element.title = t(element.dataset.i18nTitle); });
    $$('[data-language]').forEach((button) => {
      const active = button.dataset.language === language;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const themeButton = $('[data-theme-toggle]');
    if (themeButton) {
      themeButton.setAttribute('aria-label', t(theme === 'dark' ? 'aria-switch-light' : 'aria-switch-dark'));
    }
    if (persist) {
      try { localStorage.setItem('geocalc-language', language); } catch (_) {}
    }

    renderMessages();
    ['first', 'second'].forEach((problem) => {
      renderSurveyResult(problem);
      renderSurveyPlot(problem);
    });
    renderMatrixResult();
    renderTransformResult();
    renderTransformPlot();
    renderTrigResult();
    renderUnitCircle(true);
    updateTransformReadout();
  }

  function applyTheme(nextTheme, persist = true) {
    theme = nextTheme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    const themeButton = $('[data-theme-toggle]');
    if (themeButton) {
      themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
      themeButton.setAttribute('aria-label', t(theme === 'dark' ? 'aria-switch-light' : 'aria-switch-dark'));
    }
    if (persist) {
      try { localStorage.setItem('geocalc-theme', theme); } catch (_) {}
    }
    ['first', 'second'].forEach((problem) => renderSurveyPlot(problem));
    renderTransformPlot();
    renderUnitCircle(true);
  }

  $$('[data-language]').forEach((button) => {
    button.addEventListener('click', () => applyLanguage(button.dataset.language));
  });
  $('[data-theme-toggle]')?.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));

  // The two fundamental surveying problems share the existing calculation modules.
  function surveyInput(problem) {
    const form = byId(`survey-${problem}-form`);
    const formData = new FormData(form);
    const options = { unit: formData.get('angleUnit'), language };
    const read = (name, labelKey) => readRequiredNumber(form.elements.namedItem(name), t(labelKey));
    if (problem === 'first') {
      return calculateForward({
        e0: read('e0', 'start-easting'), n0: read('n0', 'start-northing'),
        distance: read('distance', 'horizontal-distance'), azimuth: read('azimuth', 'azimuth-clockwise'),
        ...options
      });
    }
    return calculateInverse({
      e1: read('e1', 'point1-easting'), n1: read('n1', 'point1-northing'),
      e2: read('e2', 'point2-easting'), n2: read('n2', 'point2-northing'),
      ...options
    });
  }

  function renderSurveyResult(problem) {
    const result = resultState.survey[problem];
    const container = byId(`survey-${problem}-result`);
    if (!container) return;
    if (!result) {
      container.innerHTML = `<p class="empty-result">${t('survey-empty')}</p>`;
      return;
    }
    const values = [
      [t('label-easting') + ' (E₂)', fmt(result.e2, 5)],
      [t('label-northing') + ' (N₂)', fmt(result.n2, 5)],
      [t('label-distance'), fmt(result.distance, 6)],
      [t('label-azimuth'), fmtAngle(result.azimuth, result.unit)],
      [t('label-delta-e'), fmt(result.dE, 6)],
      [t('label-delta-n'), fmt(result.dN, 6)],
      [t('label-quadrant'), result.quadrant]
    ];
    container.innerHTML = `<div class="result-value-grid">${values.map(([label, value]) => `
      <div class="result-value"><span>${label}</span><b>${value}</b></div>
    `).join('')}</div>`;
  }

  function renderSurveyPlot(problem) {
    const svg = byId(`survey-${problem}-svg`);
    const result = resultState.survey[problem];
    const status = byId(`survey-${problem}-plot-status`);
    if (!svg) return;
    ['play', 'pause', 'replay'].forEach((action) => {
      const button = byId(`survey-${problem}-${action}`);
      if (button) button.disabled = !result;
    });
    if (result) {
      drawSurveyPlot(result, problem);
      return;
    }
    svg.innerHTML = `<text x="360" y="190" text-anchor="middle">${t('survey-empty')}</text>`;
    if (status) status.textContent = t('waiting-calculation');
  }

  const surveyAnimations = {
    first: createSurveyingAnimation({
      getResult: () => resultState.survey.first,
      render: () => renderSurveyPlot('first'),
      reducedMotion
    }),
    second: createSurveyingAnimation({
      getResult: () => resultState.survey.second,
      render: () => renderSurveyPlot('second'),
      reducedMotion
    })
  };

  function drawSurveyPlot(result, problem) {
    const progress = surveyAnimations[problem].progress;
    const svg = byId(`survey-${problem}-svg`);
    if (!svg) return;
    const start = { x: result.e0, y: result.n0 };
    const end = { x: result.e2, y: result.n2 };
    const minimumX = Math.min(start.x, end.x);
    const maximumX = Math.max(start.x, end.x);
    const minimumY = Math.min(start.y, end.y);
    const maximumY = Math.max(start.y, end.y);
    const span = Math.max(
      maximumX - minimumX,
      maximumY - minimumY,
      Math.max(Math.abs(start.x), Math.abs(start.y), Math.abs(end.x), Math.abs(end.y), 1) * 0.012,
      1
    );
    const scale = 230 / (span * 1.65);
    const centerX = 360;
    const centerY = 196;
    const plotX = (x) => centerX + (x - (start.x + end.x) / 2) * scale;
    const plotY = (y) => centerY - (y - (start.y + end.y) / 2) * scale;
    const startX = plotX(start.x);
    const startY = plotY(start.y);
    const currentEasting = start.x + (end.x - start.x) * progress;
    const currentNorthing = start.y + (end.y - start.y) * progress;
    const currentX = plotX(currentEasting);
    const currentY = plotY(currentNorthing);
    const deltaEasting = end.x - start.x;
    const deltaNorthing = end.y - start.y;
    const screenAzimuth = Math.atan2(-deltaNorthing, deltaEasting);
    const arcRadius = Math.min(42, Math.max(18, Math.hypot(currentX - startX, currentY - startY) * 0.35));
    const arcEndX = startX + Math.cos(screenAzimuth) * arcRadius;
    const arcEndY = startY + Math.sin(screenAzimuth) * arcRadius;
    const azimuthDegrees = normalizeAngle(result.azimuth, result.unit) * (result.unit === 'grad' ? 0.9 : 1);
    const statusText = progress >= 1
      ? t('msg-survey-done', { value: fmtAngle(result.azimuth, result.unit), unit: '' })
      : t('msg-progress', { step: Math.max(0, Math.ceil(progress * 100)), total: 100 });
    const verticalGrid = Array.from({ length: 7 }, (_, index) => {
      const x = 70 + index * 103;
      return `<line class="survey-grid-line" x1="${x}" y1="25" x2="${x}" y2="345"/>`;
    }).join('');
    const horizontalGrid = Array.from({ length: 5 }, (_, index) => {
      const y = 40 + index * 78;
      return `<line class="survey-grid-line" x1="34" y1="${y}" x2="686" y2="${y}"/>`;
    }).join('');

    svg.innerHTML = `
      ${verticalGrid}${horizontalGrid}
      <path class="survey-axis" d="M42 345H688M42 345V30"/>
      <path class="survey-delta-e" d="M${startX} ${startY}L${currentX} ${startY}"/>
      <path class="survey-delta-n" d="M${currentX} ${startY}L${currentX} ${currentY}"/>
      <path class="survey-distance-line" d="M${startX} ${startY}L${currentX} ${currentY}"/>
      <path class="survey-azimuth-arc" d="M${startX} ${startY - arcRadius} A${arcRadius} ${arcRadius} 0 ${azimuthDegrees > 180 ? 1 : 0} 1 ${arcEndX} ${arcEndY}"/>
      <path class="survey-north-arrow" d="M${startX} ${startY - arcRadius + 16}V${startY - arcRadius}m0 0-5 7m5-7 5 7"/>
      <text class="survey-north-label" x="${startX}" y="${startY - arcRadius - 7}" text-anchor="middle">N</text>
      <circle class="survey-point-a" cx="${startX}" cy="${startY}" r="6"/>
      <circle class="survey-point-b" cx="${currentX}" cy="${currentY}" r="6"/>
      <text class="survey-label survey-label-a" x="${startX - 10}" y="${startY + 20}" text-anchor="end">A (E: ${fmt(start.x, 2)}, N: ${fmt(start.y, 2)})</text>
      <text class="survey-label survey-label-b" x="${currentX + 10}" y="${currentY - 10}">B (E: ${fmt(result.e2, 2)}, N: ${fmt(result.n2, 2)})</text>
      <text class="survey-component-label survey-component-e" x="${(startX + currentX) / 2}" y="${startY + 18}" text-anchor="middle">ΔE = ${fmt(result.dE * progress, 3)}</text>
      <text class="survey-component-label survey-component-n" x="${currentX + 8}" y="${(startY + currentY) / 2}">ΔN = ${fmt(result.dN * progress, 3)}</text>
      <text class="survey-distance-label" x="${(startX + currentX) / 2}" y="${(startY + currentY) / 2 - 9}" text-anchor="middle">s = ${fmt(result.distance * progress, 3)}</text>
      <text class="survey-azimuth-label" x="${startX + arcRadius + 8}" y="${startY - arcRadius / 2}">α = ${fmtAngle(result.azimuth, result.unit)}</text>
      <text class="survey-axis-label" x="676" y="365" text-anchor="end">E</text>
      <text class="survey-axis-label" x="24" y="39">N</text>
      <text class="survey-tick" x="44" y="365">ΔE scale: ${fmt(1 / scale, 3)} / unit</text>`;

    const status = byId(`survey-${problem}-plot-status`);
    if (status) status.textContent = statusText;
  }

  ['first', 'second'].forEach((problem) => {
    byId(`survey-${problem}-play`)?.addEventListener('click', () => surveyAnimations[problem].play());
    byId(`survey-${problem}-pause`)?.addEventListener('click', () => surveyAnimations[problem].pause());
    byId(`survey-${problem}-replay`)?.addEventListener('click', () => surveyAnimations[problem].play(true));
    byId(`survey-${problem}-form`)?.addEventListener('submit', (event) => {
      event.preventDefault();
      try {
        resultState.survey[problem] = surveyInput(problem);
        surveyAnimations[problem].reset();
        renderSurveyResult(problem);
        renderSurveyPlot(problem);
        setMessage(`survey-${problem}-message`, 'msg-calculated');
        surveyAnimations[problem].play(true);
      } catch (error) {
        resultState.survey[problem] = null;
        surveyAnimations[problem].reset();
        renderSurveyResult(problem);
        renderSurveyPlot(problem);
        setMessage(`survey-${problem}-message`, error.message || 'msg-invalid-number', error.variables || {}, true);
      }
    });
    byId(`survey-${problem}-form`)?.addEventListener('reset', () => setTimeout(() => {
      resultState.survey[problem] = null;
      surveyAnimations[problem].reset();
      renderSurveyResult(problem);
      renderSurveyPlot(problem);
      setMessage(`survey-${problem}-message`, '');
    }, 0));
  });

  let activeSurveyTab = 'first';
  function activateSurveyTab(problem, focus = false) {
    if (activeSurveyTab !== problem) surveyAnimations[activeSurveyTab].pause();
    activeSurveyTab = problem;
    ['first', 'second'].forEach((tab) => {
      const selected = tab === problem;
      const button = byId(`survey-${tab}-tab`);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.classList.toggle('is-active', selected);
      byId(`survey-${tab}-panel`).hidden = !selected;
      if (selected && focus) button.focus();
    });
  }
  $$('[data-survey-tab]').forEach((button) => {
    button.addEventListener('click', () => activateSurveyTab(button.dataset.surveyTab));
    button.addEventListener('keydown', (event) => {
      const tabs = ['first', 'second'];
      const currentIndex = tabs.indexOf(button.dataset.surveyTab);
      const nextIndex = event.key === 'ArrowRight' ? (currentIndex + 1) % tabs.length
        : event.key === 'ArrowLeft' ? (currentIndex + tabs.length - 1) % tabs.length
          : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (nextIndex < 0) return;
      event.preventDefault();
      activateSurveyTab(tabs[nextIndex], true);
    });
  });

  // Matrix calculator: input grid, product table, and step controls.
  function getMatrixValues(matrixName) {
    const grid = byId(`matrix-${matrixName}-grid`);
    const inputs = $$('input', grid);
    const rowCount = Number(byId(`matrix-${matrixName}-rows`).value);
    const columnCount = Number(byId(`matrix-${matrixName}-cols`).value);
    return Array.from({ length: rowCount }, (_, rowIndex) =>
      Array.from({ length: columnCount }, (_, columnIndex) => readRequiredNumber(
        inputs[rowIndex * columnCount + columnIndex],
        t('matrix-input-cell', { matrix: matrixName.toUpperCase(), row: rowIndex + 1, column: columnIndex + 1 })
      ))
    );
  }

  function buildMatrixGrid(matrixName, values) {
    const rowCount = Number(byId(`matrix-${matrixName}-rows`).value);
    const columnCount = Number(byId(`matrix-${matrixName}-cols`).value);
    const grid = byId(`matrix-${matrixName}-grid`);
    grid.style.setProperty('--matrix-columns', String(columnCount));
    grid.setAttribute('aria-label', t(matrixName === 'a' ? 'aria-matrix-a' : 'aria-matrix-b'));
    grid.innerHTML = Array.from({ length: rowCount * columnCount }, (_, index) => {
      const rowIndex = Math.floor(index / columnCount);
      const columnIndex = index % columnCount;
      const value = values?.[rowIndex]?.[columnIndex] ?? 0;
      return `<input class="form-control matrix-cell" type="number" step="any" aria-label="${matrixName.toUpperCase()} ${rowIndex + 1}, ${columnIndex + 1}" value="${value}">`;
    }).join('');
  }

  function currentMatrixValues(matrixName) {
    return $$('input', byId(`matrix-${matrixName}-grid`)).map((input) => input.value);
  }

  function setMatrixStep(index) {
    const result = resultState.matrix;
    if (!result) return;
    result.step = Math.max(-1, Math.min(result.steps.length - 1, index));
    renderMatrixResult();
  }

  const matrixAnimation = createMatrixAnimation({
    getResult: () => resultState.matrix,
    setStep: setMatrixStep,
    getSpeed: () => num(byId('matrix-speed').value) || 1,
    reducedMotion
  });

  function renderMatrixResult() {
    const result = resultState.matrix;
    const container = byId('matrix-result');
    if (!container) return;
    ['matrix-play', 'matrix-pause', 'matrix-replay', 'matrix-previous', 'matrix-next', 'matrix-speed']
      .forEach((id) => {
        const control = byId(id);
        if (control) control.disabled = !result;
      });
    if (!result) {
      container.innerHTML = `<p class="empty-result">${t('matrix-empty')}</p>`;
      byId('matrix-step-count').textContent = t('matrix-ready');
      byId('matrix-step-equation').textContent = t('matrix-step-hint');
      return;
    }

    const columnCount = result.product[0].length;
    const outputCells = result.steps.map((step, index) => `
      <span class="matrix-output-cell ${index <= result.step ? 'is-revealed' : ''}">
        ${fmt(step.value, 8)}
      </span>
    `).join('');
    container.innerHTML = `<div class="matrix-grid matrix-result-grid" style="--matrix-columns:${columnCount}">${outputCells}</div>`;
    $$('#matrix-a-grid .matrix-cell').forEach((input, index) => {
      input.classList.toggle('matrix-active-row', Math.floor(index / result.a[0].length) === result.steps[result.step]?.i);
    });
    $$('#matrix-b-grid .matrix-cell').forEach((input, index) => {
      input.classList.toggle('matrix-active-column', index % result.b[0].length === result.steps[result.step]?.j);
    });

    if (result.step < 0) {
      byId('matrix-step-count').textContent = t('matrix-ready');
      byId('matrix-step-equation').textContent = t('matrix-step-hint');
      return;
    }
    const step = result.steps[result.step];
    const products = step.terms.map((term) => `${fmt(term.a, 6)} × ${fmt(term.b, 6)}`).join(' + ');
    byId('matrix-step-count').textContent = t('msg-cell-step', {
      cell: `C${step.i + 1},${step.j + 1}`, step: result.step + 1, total: result.steps.length
    });
    byId('matrix-step-equation').textContent = `C${step.i + 1},${step.j + 1} = ${products} = ${fmt(step.value, 8)}`;
  }

  function calculateMatrix() {
    matrixAnimation.pause();
    const matrixA = getMatrixValues('a');
    const matrixB = getMatrixValues('b');
    const { product, steps } = calculateMatrixProduct(matrixA, matrixB);
    resultState.matrix = { a: matrixA, b: matrixB, product, steps, step: -1 };
    renderMatrixResult();
    setMessage('matrix-message', 'msg-calculated');
    matrixAnimation.play(true);
  }

  ['a', 'b'].forEach((matrixName) => {
    ['rows', 'cols'].forEach((dimension) => {
      byId(`matrix-${matrixName}-${dimension}`)?.addEventListener('change', () => {
        const previousValues = currentMatrixValues(matrixName);
        const previousColumnCount = Number(byId(`matrix-${matrixName}-cols`).value);
        const rowCount = Number(byId(`matrix-${matrixName}-rows`).value);
        const columnCount = Number(byId(`matrix-${matrixName}-cols`).value);
        const values = Array.from({ length: rowCount }, (_, rowIndex) =>
          Array.from({ length: columnCount }, (_, columnIndex) => previousValues[rowIndex * previousColumnCount + columnIndex] ?? '0')
        );
        matrixAnimation.pause();
        buildMatrixGrid(matrixName, values);
        resultState.matrix = null;
        renderMatrixResult();
        setMessage('matrix-message', '');
      });
    });
  });
  byId('matrix-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    try { calculateMatrix(); } catch (error) {
      matrixAnimation.pause();
      resultState.matrix = null;
      renderMatrixResult();
      setMessage('matrix-message', error.message || 'msg-matrix-cell', error.variables || {}, true);
    }
  });
  byId('matrix-form')?.addEventListener('reset', () => setTimeout(() => {
    matrixAnimation.pause();
    byId('matrix-a-rows').value = '2';
    byId('matrix-a-cols').value = '2';
    byId('matrix-b-rows').value = '2';
    byId('matrix-b-cols').value = '2';
    buildMatrixGrid('a', [[1, 2], [3, 4]]);
    buildMatrixGrid('b', [[5, 6], [7, 8]]);
    resultState.matrix = null;
    renderMatrixResult();
    setMessage('matrix-message', '');
  }, 0));
  byId('matrix-play')?.addEventListener('click', () => matrixAnimation.play());
  byId('matrix-pause')?.addEventListener('click', () => matrixAnimation.pause());
  byId('matrix-replay')?.addEventListener('click', () => matrixAnimation.play(true));
  byId('matrix-next')?.addEventListener('click', () => {
    matrixAnimation.pause();
    setMatrixStep((resultState.matrix?.step ?? -1) + 1);
  });
  byId('matrix-previous')?.addEventListener('click', () => {
    matrixAnimation.pause();
    setMatrixStep((resultState.matrix?.step ?? 0) - 1);
  });
  byId('matrix-speed')?.addEventListener('input', (event) => {
    byId('matrix-speed-value').textContent = `${event.target.value}×`;
    if (matrixAnimation.running) matrixAnimation.play();
  });

  // Coordinate transformation calculator and its animated plot.
  let referencePointCount = 0;
  let transformZoom = 1;
  const transformationAnimation = createTransformationAnimation({
    getResult: () => resultState.transform,
    onProgress: () => { renderTransformPlot(); updateTransformReadout(); },
    getSpeed: () => num(byId('animation-speed').value) || 1,
    reducedMotion
  });

  function addReference(values = {
    name: String.fromCharCode(65 + referencePointCount),
    sourceX: '', sourceY: '', targetX: '', targetY: ''
  }) {
    const row = document.createElement('div');
    row.className = 'reference-row';
    row.dataset.refId = String(referencePointCount++);
    row.innerHTML = `
      <div class="reference-row-heading">
        <span class="reference-name">${escapeHTML(values.name)}</span>
        <button type="button" class="remove-reference" aria-label="Remove reference point" title="Remove reference point">×</button>
      </div>
      <div class="reference-coordinate-grid">
        <label class="field-label source-label"><span>${t('source-x')}</span><input class="form-control" data-ref="sx" type="number" step="any" value="${escapeHTML(values.sourceX)}"></label>
        <label class="field-label source-label"><span>${t('source-y')}</span><input class="form-control" data-ref="sy" type="number" step="any" value="${escapeHTML(values.sourceY)}"></label>
        <label class="field-label target-label"><span>${t('target-system')} X</span><input class="form-control" data-ref="tx" type="number" step="any" value="${escapeHTML(values.targetX)}"></label>
        <label class="field-label target-label"><span>${t('target-system')} Y</span><input class="form-control" data-ref="ty" type="number" step="any" value="${escapeHTML(values.targetY)}"></label>
      </div>`;
    row.querySelector('.remove-reference').addEventListener('click', () => {
      if ($$('.reference-row').length <= 2) return;
      row.remove();
      syncReferenceNames();
      resultState.transform = null;
      renderTransformResult();
      renderTransformPlot();
      setMessage('transformation-message', '');
    });
    byId('reference-points').append(row);
    syncReferenceNames();
  }

  function syncReferenceNames() {
    const rows = $$('.reference-row');
    rows.forEach((row, index) => {
      row.querySelector('.reference-name').textContent = String.fromCharCode(65 + index);
      row.querySelector('.remove-reference').disabled = rows.length <= 2;
    });
  }

  function readReferences() {
    const points = $$('.reference-row').map((row, index) => {
      const pointName = String.fromCharCode(65 + index);
      return {
        name: pointName,
        sourceX: readRequiredNumber(row.querySelector('[data-ref="sx"]'), t('source-x')),
        sourceY: readRequiredNumber(row.querySelector('[data-ref="sy"]'), t('source-y')),
        targetX: readRequiredNumber(row.querySelector('[data-ref="tx"]'), `${t('target-system')} X`),
        targetY: readRequiredNumber(row.querySelector('[data-ref="ty"]'), `${t('target-system')} Y`)
      };
    });
    if (points.length < 2) throw new Error('msg-ref-min');
    const sameCoordinate = (first, second) => Math.hypot(first[0] - second[0], first[1] - second[1]) < 1e-12;
    const duplicateSource = points.some((point, index) => points.slice(index + 1).some((other) =>
      sameCoordinate([point.sourceX, point.sourceY], [other.sourceX, other.sourceY])
    ));
    const duplicateTarget = points.some((point, index) => points.slice(index + 1).some((other) =>
      sameCoordinate([point.targetX, point.targetY], [other.targetX, other.targetY])
    ));
    if (duplicateSource) throw new Error('msg-ref-duplicate-source');
    if (duplicateTarget) throw new Error('msg-ref-duplicate-target');
    return points;
  }

  function updateTransformReadout() {
    const progress = transformationAnimation.progress;
    const info = byId('transform-stage-info');
    const status = byId('simulation-status');
    if (!info || !status) return;
    if (!resultState.transform) {
      status.textContent = t('waiting-calculation');
      info.innerHTML = `<span class="stage-chip">${t('ready')}</span><div><b>${t('enter-shared-points')}</b><small>${t('auto-plot-scale')}</small></div>`;
      return;
    }

    const messageKey = progress < 1 ? 'msg-stage-scaling'
      : progress < 2 ? 'msg-stage-rotation'
        : progress < 3 ? 'msg-stage-translation' : 'msg-stage-complete';
    const stageIndex = Math.min(2, Math.floor(progress));
    const stageName = ['scaling', 'rotation', 'translation'][stageIndex];
    status.textContent = t(messageKey);
    info.innerHTML = `
      <span class="stage-chip ${progress >= 3 ? 'complete' : ''}">
        ${progress >= 3 ? t('msg-stage-complete') : t(`stage-${stageName}`)}
      </span>
      <div><b>${t(messageKey)}</b><small>${t('msg-progress', {
        step: Math.min(3, Math.floor(progress) + 1), total: 3
      })}</small></div>`;
    $$('.simulation-formula').forEach((element, index) => {
      element.classList.toggle('active', Math.floor(progress) === index && progress < 3);
      element.classList.toggle('completed', progress >= index + 1);
    });
  }

  function renderTransformResult() {
    const result = resultState.transform;
    const container = byId('transformation-result');
    if (!container) return;
    [
      'animation-play', 'animation-pause', 'animation-replay', 'animation-reset',
      'animation-step', 'animation-speed', 'zoom-in', 'zoom-out'
    ].forEach((id) => {
      const control = byId(id);
      if (control) control.disabled = !result;
    });
    if (!result) {
      container.innerHTML = `<p class="empty-result">${t('transform-empty')}</p>`;
      ['stage-scale-value', 'stage-rotation-value', 'stage-translation-value'].forEach((id) => {
        byId(id).textContent = '—';
      });
      return;
    }

    const parameters = result.params;
    byId('stage-scale-value').textContent = fmt(parameters.scale, 8);
    byId('stage-rotation-value').textContent = `${fmt(parameters.rotation * 180 / Math.PI, 6)}°`;
    byId('stage-translation-value').textContent = `(${fmt(parameters.tx, 5)}, ${fmt(parameters.ty, 5)})`;
    const parameterCards = [
      [t('label-scale'), fmt(parameters.scale, 8)],
      [t('label-rotation'), `${fmt(parameters.rotation * 180 / Math.PI, 6)}°`],
      [t('label-translation-x'), fmt(parameters.tx, 6)],
      [t('label-translation-y'), fmt(parameters.ty, 6)]
    ].map(([label, value]) => `<div class="result-value"><span>${label}</span><b>${value}</b></div>`).join('');
    const residualRows = result.residuals.map((residual) => `
      <tr><th>${escapeHTML(residual.name)}</th><td>${fmt(residual.dx, 6)}</td>
      <td>${fmt(residual.dy, 6)}</td><td>${fmt(residual.residual, 6)}</td></tr>
    `).join('');
    container.innerHTML = `
      <div class="parameter-grid">${parameterCards}</div>
      <div class="converted-point">
        <span>${escapeHTML(result.pointName)} · ${t('label-transformed-point')}</span>
        <b>X′ = ${fmt(result.converted.x, 6)}</b><b>Y′ = ${fmt(result.converted.y, 6)}</b>
      </div>
      <div class="table-scroll residual-table"><table class="data-table">
        <thead><tr><th>${t('label-reference')}</th><th>vX</th><th>vY</th><th>${t('label-distance')}</th></tr></thead>
        <tbody>${residualRows}</tbody>
      </table></div>`;
  }

  function renderTransformPlot() {
    const svg = byId('transform-svg');
    const result = resultState.transform;
    if (!svg) return;
    if (!result) {
      svg.innerHTML = `<text x="400" y="240" text-anchor="middle">${t('transform-empty')}</text>`;
      return;
    }
    const points = result.refs.flatMap((point) => [
      { x: point.sourceX, y: point.sourceY }, { x: point.targetX, y: point.targetY }
    ]).concat(result.point, result.converted);
    const minimumX = Math.min(...points.map((point) => point.x));
    const maximumX = Math.max(...points.map((point) => point.x));
    const minimumY = Math.min(...points.map((point) => point.y));
    const maximumY = Math.max(...points.map((point) => point.y));
    const span = Math.max(maximumX - minimumX, maximumY - minimumY, 1) * 1.35 / transformZoom;
    const scale = 360 / span;
    const centerX = (minimumX + maximumX) / 2;
    const centerY = (minimumY + maximumY) / 2;
    const plotX = (x) => 400 + (x - centerX) * scale;
    const plotY = (y) => 240 - (y - centerY) * scale;
    const verticalGrid = Array.from({ length: 9 }, (_, index) => {
      const x = 60 + index * 85;
      return `<line class="plot-grid-line" x1="${x}" y1="32" x2="${x}" y2="448"/>`;
    }).join('');
    const horizontalGrid = Array.from({ length: 6 }, (_, index) => {
      const y = 45 + index * 78;
      return `<line class="plot-grid-line" x1="42" y1="${y}" x2="758" y2="${y}"/>`;
    }).join('');
    // Display the actual Cartesian axes only when zero is in the visible range.
    // The viewport may be centred on non-zero coordinates; its centre is not the origin.
    const originX = plotX(0);
    const originY = plotY(0);
    const axes = [
      originY >= 32 && originY <= 448 ? `<line class="plot-axis" x1="42" y1="${originY}" x2="758" y2="${originY}"/>` : '',
      originX >= 42 && originX <= 758 ? `<line class="plot-axis" x1="${originX}" y1="32" x2="${originX}" y2="448"/>` : ''
    ].join('');
    const xTicks = Array.from({ length: 9 }, (_, index) => {
      const x = 60 + index * 85;
      return `<text class="plot-tick" x="${x}" y="466" text-anchor="middle">${fmt(centerX + (x - 400) / scale, 2)}</text>`;
    }).join('');
    const yTicks = Array.from({ length: 6 }, (_, index) => {
      const y = 45 + index * 78;
      return `<text class="plot-tick" x="38" y="${y + 3}" text-anchor="end">${fmt(centerY + (240 - y) / scale, 2)}</text>`;
    }).join('');
    const stage = Math.min(3, transformationAnimation.progress);
    const referenceLines = result.refs.map((point) => {
      const current = currentPointAtStage({ x: point.sourceX, y: point.sourceY }, result.params, stage);
      return `
        <line class="plot-correspondence" ${Math.hypot(point.targetX - point.sourceX, point.targetY - point.sourceY) * scale > 16 ? 'marker-end="url(#transform-reference-arrow)"' : ''} x1="${plotX(point.sourceX)}" y1="${plotY(point.sourceY)}" x2="${plotX(point.targetX)}" y2="${plotY(point.targetY)}"/>
        <circle class="plot-source-point" cx="${plotX(point.sourceX)}" cy="${plotY(point.sourceY)}" r="5"/>
        <circle class="plot-target-point" cx="${plotX(point.targetX)}" cy="${plotY(point.targetY)}" r="5"/>
        <circle class="plot-moving-point" cx="${plotX(current.x)}" cy="${plotY(current.y)}" r="3"/>
        <text class="plot-label plot-source-label" x="${plotX(point.sourceX) + 7}" y="${plotY(point.sourceY) - 8}">${escapeHTML(point.name)}ₛ</text>
        <text class="plot-label plot-target-label" x="${plotX(point.targetX) + 7}" y="${plotY(point.targetY) - 8}">${escapeHTML(point.name)}ₜ</text>`;
    }).join('');
    const current = currentPointAtStage(result.point, result.params, stage);
    svg.innerHTML = `
      <defs>
        <marker id="transform-reference-arrow" viewBox="0 0 10 10" refX="14" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto" overflow="visible">
          <path class="plot-reference-arrowhead" d="M0 0 L10 5 L0 10 Z"/>
        </marker>
        <marker id="transform-new-arrow" viewBox="0 0 10 10" refX="17" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto" overflow="visible">
          <path class="plot-new-arrowhead" d="M0 0 L10 5 L0 10 Z"/>
        </marker>
      </defs>
      ${verticalGrid}${horizontalGrid}${axes}${xTicks}${yTicks}
      <text class="plot-axis-label" x="774" y="466">X</text><text class="plot-axis-label" x="38" y="22">Y</text>
      ${referenceLines}
      <line class="plot-new-point-path" ${Math.hypot(current.x - result.point.x, current.y - result.point.y) * scale > 16 ? 'marker-end="url(#transform-new-arrow)"' : ''} x1="${plotX(result.point.x)}" y1="${plotY(result.point.y)}" x2="${plotX(current.x)}" y2="${plotY(current.y)}"/>
      <circle class="plot-new-source" cx="${plotX(result.point.x)}" cy="${plotY(result.point.y)}" r="6"/>
      <circle class="plot-new-current" cx="${plotX(current.x)}" cy="${plotY(current.y)}" r="6"/>
      <text class="plot-label plot-new-label" x="${plotX(current.x) + 8}" y="${plotY(current.y) - 9}">${escapeHTML(result.pointName)}</text>
      <text class="plot-scale-label" x="54" y="16">${t('auto-plot-scale')} · ${fmt(1 / scale, 4)} / unit</text>`;
  }

  function calculateTransform() {
    const referencePoints = readReferences();
    const fit = fitHelmert(referencePoints);
    const pointX = readRequiredNumber(byId('new-point-x'), t('source-x'));
    const pointY = readRequiredNumber(byId('new-point-y'), t('source-y'));
    const point = { x: pointX, y: pointY };
    resultState.transform = {
      refs: referencePoints,
      params: fit.parameters,
      residuals: fit.residuals,
      point,
      pointName: byId('new-point-name').value.trim() || 'P',
      converted: applyHelmert(point, fit.parameters)
    };
    transformationAnimation.reset();
    renderTransformResult();
    renderTransformPlot();
    updateTransformReadout();
    setMessage('transformation-message', 'msg-points', { count: referencePoints.length });
    transformationAnimation.play(true);
  }

  byId('transformation-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    try { calculateTransform(); } catch (error) {
      resultState.transform = null;
      renderTransformResult();
      renderTransformPlot();
      updateTransformReadout();
      setMessage('transformation-message', error.message || 'msg-ref-number', error.variables || {}, true);
    }
  });
  byId('transformation-form')?.addEventListener('reset', () => setTimeout(() => {
    transformationAnimation.pause();
    byId('reference-points').innerHTML = '';
    referencePointCount = 0;
    [
      { name: 'A', sourceX: 100, sourceY: 200, targetX: -100, targetY: 600 },
      { name: 'B', sourceX: 200, sourceY: 200, targetX: -100, targetY: 800 },
      { name: 'C', sourceX: 100, sourceY: 300, targetX: -300, targetY: 600 }
    ].forEach(addReference);
    byId('new-point-name').value = 'P';
    byId('new-point-x').value = '105';
    byId('new-point-y').value = '205';
    resultState.transform = null;
    transformationAnimation.reset();
    transformZoom = 1;
    renderTransformResult();
    renderTransformPlot();
    updateTransformReadout();
    setMessage('transformation-message', '');
  }, 0));
  byId('add-reference')?.addEventListener('click', () => addReference());
  byId('animation-play')?.addEventListener('click', () => transformationAnimation.play());
  byId('animation-pause')?.addEventListener('click', () => transformationAnimation.pause());
  byId('animation-replay')?.addEventListener('click', () => transformationAnimation.play(true));
  byId('animation-reset')?.addEventListener('click', () => transformationAnimation.reset());
  byId('animation-step')?.addEventListener('click', () => transformationAnimation.step());
  byId('animation-speed')?.addEventListener('input', (event) => {
    byId('animation-speed-value').textContent = `${event.target.value}×`;
    if (transformationAnimation.running) transformationAnimation.play();
  });
  byId('zoom-in')?.addEventListener('click', () => {
    transformZoom = Math.min(8, transformZoom * 1.2);
    renderTransformPlot();
  });
  byId('zoom-out')?.addEventListener('click', () => {
    transformZoom = Math.max(0.3, transformZoom / 1.2);
    renderTransformPlot();
  });

  // Trigonometry calculator and interactive unit circle.
  function getTrigAngles() {
    const inputs = $$('.trig-angle');
    const angleKeys = ['angle-one', 'angle-two', 'angle-three', 'angle-four'];
    if (inputs.length !== angleKeys.length) throw new Error('msg-trig-values');
    return inputs.map((input, index) => readRequiredNumber(input, t(angleKeys[index])));
  }

  function renderTrigResult() {
    const result = resultState.trig;
    const container = byId('trigonometric-result');
    if (!container) return;
    if (!result) {
      container.innerHTML = `<p class="empty-result">${t('trig-empty')}</p>`;
      return;
    }

    const cell = (value) => value === null
      ? `<td><span class="undefined-value">${t('msg-angle-undefined')}</span></td>`
      : `<td>${fmt(value, 8)}</td>`;
    const angleNames = ['one', 'two', 'three', 'four'];
    const rows = result.map((angle, index) => {
      return `<tr>
        <th>${t(`angle-${angleNames[index]}`)} · ${fmt(angle.input, 6)}</th>
        <td>${fmt(angle.degree, 6)}°</td><td>${fmt(angle.grad, 6)} gon</td>
        ${cell(angle.degreeValues.sine)}${cell(angle.degreeValues.cosine)}${cell(angle.degreeValues.tangent)}
        ${cell(angle.gradValues.sine)}${cell(angle.gradValues.cosine)}${cell(angle.gradValues.tangent)}
      </tr>`;
    }).join('');

    container.innerHTML = `
      <table class="data-table trig-table">
        <thead><tr>
          <th>${t('label-input-angle')}</th><th>${t('label-degree')}</th><th>${t('label-grad')}</th>
          <th>${t('label-sin-degree')}</th><th>${t('label-cos-degree')}</th><th>${t('label-tan-degree')}</th>
          <th>${t('label-sin-grad')}</th><th>${t('label-cos-grad')}</th><th>${t('label-tan-grad')}</th>
        </tr></thead><tbody>${rows}</tbody>
      </table>`;
  }

  function trigAnglesSafe() {
    try { return getTrigAngles(); } catch (_) { return null; }
  }

  function drawCircle(angle) {
    const svg = byId('unit-circle-svg');
    if (!svg) return;
    const centerX = 210;
    const centerY = 170;
    const radius = 112;
    const geometry = calculateUnitCircleGeometry(angle, radius, centerX, centerY);
    const { pointX, pointY, tangent, tangentDefined } = geometry;
    const arcEndX = pointX;
    const arcEndY = pointY;
    const largeArc = geometry.angleInDegrees > 180 ? 1 : 0;
    let drawing = `
      <circle cx="${centerX}" cy="${centerY}" r="${radius}" class="unit-circle-outline"/>
      <path d="M65 ${centerY}H360M${centerX} 310V30" class="unit-circle-axis"/>
      <text x="366" y="174" class="unit-circle-axis-label">x</text>
      <text x="214" y="25" class="unit-circle-axis-label">y</text>
      <path d="M${centerX + radius} ${centerY} A${radius} ${radius} 0 ${largeArc} 0 ${arcEndX} ${arcEndY}" class="circle-angle-arc"/>
      <path d="M${centerX} ${centerY}L${pointX} ${pointY}" class="circle-radius"/>
      <path d="M${centerX} ${centerY}L${pointX} ${centerY}" class="circle-cosine"/>
      <path d="M${pointX} ${centerY}L${pointX} ${pointY}" class="circle-sine"/>`;
    if (tangentDefined) {
      const tangentX = centerX + radius;
      const tangentY = Math.max(25, Math.min(315, centerY - radius * tangent));
      drawing += `
        <path d="M${tangentX} ${tangentY}V${centerY}" class="circle-tangent-guide"/>
        <path d="M${centerX} ${centerY}L${tangentX} ${tangentY}" class="circle-tangent"/>
        <text class="circle-tangent-label" x="${tangentX + 7}" y="${Math.max(26, tangentY)}">tan θ</text>`;
    } else {
      drawing += `<text class="circle-undefined-label" x="${centerX + radius + 8}" y="${centerY - 12}">${t('msg-angle-undefined')}</text>`;
    }
    drawing += `
      <circle class="circle-point" cx="${pointX}" cy="${pointY}" r="5"/>
      <text class="circle-coordinate-label" x="${pointX + 8}" y="${pointY - 9}">(${fmt(geometry.cosine, 3)}, ${fmt(geometry.sine, 3)})</text>
      <text class="circle-angle-label" x="${centerX + 34}" y="${centerY - 18}">θ = ${fmt(geometry.angleInDegrees, 3)}°</text>`;
    svg.innerHTML = drawing;
    byId('circle-angle-value').textContent = `${fmt(geometry.angleInDegrees, 5)}° · ${fmt(geometry.angleInGrads, 5)} gon`;
    byId('circle-cos-value').textContent = fmt(geometry.cosine, 8);
    byId('circle-sin-value').textContent = fmt(geometry.sine, 8);
    byId('circle-tan-value').textContent = tangentDefined ? fmt(tangent, 8) : t('msg-angle-undefined');
  }

  const circleAnimation = createUnitCircleAnimation({
    render: drawCircle,
    normalizeAngle,
    getSpeed: () => num(byId('circle-speed').value) || 1,
    reducedMotion
  });
  function renderUnitCircle(instant = false) {
    const angles = trigAnglesSafe();
    if (!angles) return;
    const selectedIndex = Number(byId('trig-angle-choice')?.value || 0);
    const unit = byId('trig-input-unit')?.value || 'degree';
    const angleDegrees = convertAngleToDegrees(angles[selectedIndex], unit);
    circleAnimation.setTarget(angleDegrees, instant);
  }

  function calculateTrig() {
    const unit = byId('trig-input-unit').value;
    resultState.trig = calculateTrigonometryValues(getTrigAngles(), unit);
    renderTrigResult();
    renderUnitCircle();
    setMessage('trigonometric-message', 'msg-calculated');
  }

  byId('trigonometric-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    try { calculateTrig(); } catch (error) {
      resultState.trig = null;
      renderTrigResult();
      setMessage('trigonometric-message', error.message || 'msg-trig-values', error.variables || {}, true);
    }
  });
  byId('trigonometric-form')?.addEventListener('reset', () => setTimeout(() => {
    resultState.trig = null;
    renderTrigResult();
    setMessage('trigonometric-message', '');
    renderUnitCircle(true);
  }, 0));
  byId('trig-angle-choice')?.addEventListener('change', () => renderUnitCircle());
  byId('trig-input-unit')?.addEventListener('change', () => {
    renderUnitCircle();
    if (!resultState.trig) return;
    try {
      resultState.trig = calculateTrigonometryValues(getTrigAngles(), byId('trig-input-unit').value);
      renderTrigResult();
    } catch (_) {}
  });
  $$('.trig-angle').forEach((input) => input.addEventListener('input', () => {
    renderUnitCircle();
    if (!resultState.trig) return;
    try {
      resultState.trig = calculateTrigonometryValues(getTrigAngles(), byId('trig-input-unit').value);
      renderTrigResult();
    } catch (_) {}
  }));
  byId('circle-play')?.addEventListener('click', () => circleAnimation.play());
  byId('circle-pause')?.addEventListener('click', () => circleAnimation.pause());
  byId('circle-replay')?.addEventListener('click', () => circleAnimation.play(true));
  byId('circle-speed')?.addEventListener('input', (event) => {
    byId('circle-speed-value').textContent = `${event.target.value}×`;
  });

  // Sample data and initial screen state.
  function loadSample(kind) {
    if (kind === 'survey-first') byId('survey-first-form').reset();
    if (kind === 'survey-second') byId('survey-second-form').reset();
    if (kind === 'matrix') {
      byId('matrix-a-rows').value = '2';
      byId('matrix-a-cols').value = '3';
      byId('matrix-b-rows').value = '3';
      byId('matrix-b-cols').value = '2';
      buildMatrixGrid('a', [[1, 2, 3], [4, 5, 6]]);
      buildMatrixGrid('b', [[7, 8], [9, 10], [11, 12]]);
      resultState.matrix = null;
      renderMatrixResult();
    }
    if (kind === 'transformation') byId('transformation-form').reset();
    if (kind === 'trigonometry') {
      byId('trig-input-unit').value = 'degree';
      $$('.trig-angle').forEach((input, index) => { input.value = ['30', '45', '60', '90'][index]; });
      resultState.trig = null;
      renderTrigResult();
      renderUnitCircle(true);
    }

    const messageIds = {
      'survey-first': 'survey-first-message', 'survey-second': 'survey-second-message',
      matrix: 'matrix-message',
      transformation: 'transformation-message', trigonometry: 'trigonometric-message'
    };
    if (messageIds[kind]) setMessage(messageIds[kind], '');
  }

  $$('[data-sample]').forEach((button) => {
    button.addEventListener('click', () => loadSample(button.dataset.sample));
  });

  buildMatrixGrid('a', [[1, 2], [3, 4]]);
  buildMatrixGrid('b', [[5, 6], [7, 8]]);
  [
    { name: 'A', sourceX: 100, sourceY: 200, targetX: -100, targetY: 600 },
    { name: 'B', sourceX: 200, sourceY: 200, targetX: -100, targetY: 800 },
    { name: 'C', sourceX: 100, sourceY: 300, targetX: -300, targetY: 600 }
  ].forEach(addReference);

  try {
    if (localStorage.getItem('geocalc-theme') === 'dark') theme = 'dark';
    if (localStorage.getItem('geocalc-language') === 'tr') language = 'tr';
  } catch (_) {}
  applyTheme(theme, false);
  applyLanguage(language, false);
})();
