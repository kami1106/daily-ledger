/*
 * 日常账本 — app.js
 * Rendering, interactions and browser-local persistence.
 */

import {
  STORAGE_KEY, ROUTES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS,
  getCategory, categoriesFor, paymentLabel,
  currentMonth, todayISO, isMonthKey, isDateISO, monthDays, shiftMonth, weekdayCN, dayLabelCN,
  formatMoney, formatMoneyCompact, formatPercent, centsToInput, centsToBudgetInput, parseAmountToCents,
  formatFileSize, generateId,
  summarizeMonth, transactionsInMonth, sortByNewest, expenseByDay, totalBudgetCents,
  createEmptyState, createDemoState, normalizeState, parseImport, buildBackup, toCSV,
} from './core.js';

const NAV_ITEMS = [
  { route: 'overview', label: '总览', icon: 'overview' },
  { route: 'ledger', label: '明细', icon: 'ledger' },
  { route: 'budget', label: '预算', icon: 'budget' },
  { route: 'data', label: '数据', icon: 'data' },
];

const ROUTE_LABELS = { overview: '总览', ledger: '明细', budget: '预算', data: '数据' };
const MAX_RENDERED_ROWS = 300;
const DEFAULT_FILTERS = () => ({ query: '', type: 'all' });

const els = {
  main: document.getElementById('main'),
  primaryNav: document.getElementById('primary-nav'),
  mobileNav: document.getElementById('mobile-nav'),
  monthView: document.getElementById('month-view'),
  monthReturn: document.getElementById('month-return'),
  prevMonth: document.querySelector('[data-action="prev-month"]'),
  nextMonth: document.getElementById('next-month'),
  txDialog: document.getElementById('tx-dialog'),
  txForm: document.getElementById('tx-form'),
  txDialogTitle: document.getElementById('tx-dialog-title'),
  txType: document.getElementById('tx-type'),
  txAmount: document.getElementById('tx-amount'),
  txCategory: document.getElementById('tx-category'),
  txCategoryPicker: document.getElementById('tx-category-picker'),
  txDate: document.getElementById('tx-date'),
  txPayment: document.getElementById('tx-payment'),
  txNote: document.getElementById('tx-note'),
  txError: document.getElementById('tx-form-error'),
  txSubmitLabel: document.getElementById('tx-submit-label'),
  budgetDialog: document.getElementById('budget-dialog'),
  budgetForm: document.getElementById('budget-form'),
  budgetFields: document.getElementById('budget-fields'),
  budgetError: document.getElementById('budget-form-error'),
  budgetPreview: document.getElementById('budget-total-preview'),
  confirmDialog: document.getElementById('confirm-dialog'),
  confirmForm: document.getElementById('confirm-form'),
  confirmTitle: document.getElementById('confirm-title'),
  confirmMessage: document.getElementById('confirm-message'),
  confirmOk: document.getElementById('confirm-ok'),
  confirmCancel: document.getElementById('confirm-cancel'),
  importFile: document.getElementById('import-file'),
  toastRegion: document.getElementById('toast-region'),
};

let state;
let ui;
let bootNotice = '';
let editingId = null;
let confirmResolver = null;
let trendChartModel = null;
let lastChartCompact = null;

/* -------------------------------------------------------------------------- */
/* Basics                                                                     */
/* -------------------------------------------------------------------------- */

const pad2 = (value) => String(value).padStart(2, '0');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function routeFromHash() {
  const match = window.location.hash.match(/^#\/([a-z]+)/);
  return match && ROUTES.includes(match[1]) ? match[1] : 'overview';
}

function moneyParts(cents) {
  const rounded = Math.round(Number(cents) || 0);
  const [whole, fraction] = formatMoney(Math.abs(rounded), { symbol: false }).split('.');
  return { sign: rounded < 0 ? '−' : '', whole, fraction };
}

function formatDateDot(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

function fileStamp(date = new Date()) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

function statusLabel(status, pct = null) {
  if (status === 'over') return '超出预算';
  if (status === 'warn') return pct != null && pct >= 100 ? '额度用尽' : '接近上限';
  if (status === 'ok') return '正常';
  return '未设预算';
}

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

function loadState() {
  let stored = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    bootNotice = '浏览器本地存储暂时不可用。现在可以浏览演示数据，但新增内容可能无法保存。';
    return createDemoState(new Date());
  }
  if (stored) {
    try {
      return normalizeState(JSON.parse(stored), new Date());
    } catch {
      bootNotice = '本地账簿读取失败，原始内容已另存为恢复副本，并临时载入了演示数据。';
      try { window.localStorage.setItem(`${STORAGE_KEY}:recovery:${Date.now()}`, stored); } catch { /* best effort */ }
    }
  }
  const demo = createDemoState(new Date());
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
  } catch {
    bootNotice = '浏览器拒绝了本地存储，当前数据只存在于本次页面会话中。';
  }
  return demo;
}

function loadUi() {
  return { route: routeFromHash(), month: currentMonth(new Date()), filters: DEFAULT_FILTERS() };
}

function renderPage() {
  const now = new Date();
  const renderers = { overview: renderOverview, ledger: renderLedger, budget: renderBudget, data: renderData };
  trendChartModel = null;
  els.main.innerHTML = (renderers[ui.route] || renderOverview)(now);
  if (ui.route === 'overview') initTrendChart();
}

/** Save the whole next state, then re-render. Returns false when storage rejects the write. */
function commit(nextState, { message = '', kind = 'success' } = {}) {
  nextState.updatedAt = new Date().toISOString();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    showToast('保存失败：浏览器本地存储不可用或空间不足。请先导出备份。', 'error', { duration: 6000 });
    return false;
  }
  state = nextState;
  renderPage();
  if (message) showToast(message, kind);
  return true;
}

function goToMonth(month) {
  if (!isMonthKey(month)) return;
  ui.month = month;
  updateChrome();
  renderPage();
}

function resetUiAfterLedgerSwap() {
  ui.month = currentMonth(new Date());
  ui.filters = DEFAULT_FILTERS();
}

function updateChrome() {
  document.title = `${ROUTE_LABELS[ui.route] || '总览'} · 日常账本`;
  els.monthView.textContent = ui.month.replace('-', '.');
  const thisMonth = currentMonth(new Date());
  els.nextMonth.disabled = ui.month >= thisMonth;
  els.prevMonth.disabled = ui.month <= '1900-01';
  els.monthReturn.hidden = ui.month === thisMonth;
  document.querySelectorAll('[data-route]').forEach((link) => {
    const active = link.dataset.route === ui.route;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

/* -------------------------------------------------------------------------- */
/* Toast + confirm                                                            */
/* -------------------------------------------------------------------------- */

function showToast(message, kind = 'info', { duration = 3600, undo = null } = {}) {
  if (!els.toastRegion) return null;
  while (els.toastRegion.children.length >= 3) els.toastRegion.firstElementChild.remove();
  const node = document.createElement('div');
  node.className = `toast is-${kind}`;
  const text = document.createElement('div');
  text.className = 'toast-message';
  text.textContent = message;
  node.appendChild(text);
  let timer = null;
  const dismiss = () => {
    if (!node.isConnected) return;
    window.clearTimeout(timer);
    node.classList.add('is-leaving');
    window.setTimeout(() => node.remove(), 190);
  };
  if (undo && typeof undo.run === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-undo';
    button.textContent = undo.label || '撤销';
    button.addEventListener('click', () => {
      undo.run();
      dismiss();
    });
    node.appendChild(button);
  }
  els.toastRegion.appendChild(node);
  if (duration > 0) timer = window.setTimeout(dismiss, undo ? Math.max(duration, 6500) : duration);
  return { dismiss };
}

function askConfirm({ title, message, confirmLabel = '确认', danger = true }) {
  if (els.confirmDialog.open) return Promise.resolve(false);
  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  els.confirmOk.textContent = confirmLabel;
  els.confirmOk.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
  els.confirmDialog.showModal();
  return new Promise((resolve) => { confirmResolver = resolve; });
}

/* -------------------------------------------------------------------------- */
/* Shared markup                                                              */
/* -------------------------------------------------------------------------- */

function pageHead(title, right = '') {
  return `<header class="page-head"><h1>${title}</h1>${right}</header>`;
}

function demoStrip() {
  if (!state.isDemo) return '';
  return `
    <div class="demo-strip" role="status">
      <span class="demo-mark" aria-hidden="true"></span>
      <span><strong>演示数据</strong>　以下是示例内容，正式记账前请先清空。</span>
      <button type="button" class="text-btn" data-action="clear-demo">清空演示并开始记账<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button>
    </div>`;
}

function categoryIcon(category) {
  return `<span class="tx-icon" aria-hidden="true"><svg class="icon"><use href="#ic-${category.icon}"></use></svg></span>`;
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

function expenseChangeMarkup(summary) {
  const delta = summary.expenseDeltaPct;
  if (delta == null) {
    return `<span class="change is-neutral">—</span><span>${summary.expenseCents === 0 && summary.prevExpenseCents === 0 ? '上月也没有支出' : '上月暂无支出'}</span>`;
  }
  if (Math.abs(delta) < 0.05) return '<span class="change is-neutral">持平</span><span>与上月支出相同</span>';
  const down = delta < 0;
  const diff = Math.abs(summary.expenseCents - summary.prevExpenseCents);
  return `<span class="change ${down ? 'is-good' : 'is-bad'}">${down ? '↓' : '↑'} ${Math.abs(delta).toFixed(1)}%</span><span>较上月${down ? '少' : '多'} ${formatMoney(diff)}</span>`;
}

function budgetTone(pct) {
  if (pct == null) return '';
  if (pct > 100) return 'is-over';
  if (pct >= 80) return 'is-warn';
  return '';
}

function barMarkup(pct, timePct = null, label = '') {
  const width = Math.max(0, Math.min(100, pct ?? 0)).toFixed(1);
  const pin = timePct == null ? '' : `<span class="bar-time" style="left:${Math.max(0, Math.min(100, timePct)).toFixed(1)}%"></span>`;
  return `<div class="bar" role="img" aria-label="${escapeHtml(label)}"><span class="bar-fill" style="width:${width}%"></span>${pin}</div>`;
}

function heroBudgetMarkup(summary) {
  if (summary.budgetCents <= 0) {
    return `
      <div class="hero-budget is-unset">
        <div class="hero-budget-top"><span>本月预算</span><strong>未设置</strong></div>
        <p class="hero-budget-note">设好预算后，这里会显示已用比例和剩余额度。</p>
        <button type="button" class="text-btn" data-action="edit-budgets">设置预算<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button>
      </div>`;
  }
  const pct = summary.usagePct;
  const tone = budgetTone(pct);
  const shown = formatPercent(pct);
  const remaining = summary.remainingCents >= 0
    ? `剩余 ${formatMoney(summary.remainingCents)}`
    : `超出 ${formatMoney(-summary.remainingCents)}`;
  return `
    <div class="hero-budget ${tone}">
      <div class="hero-budget-top"><span>预算已用</span><strong>${shown}</strong></div>
      ${barMarkup(pct, summary.timePct, `预算已用 ${shown}，时间进度 ${formatPercent(summary.timePct)}`)}
      <div class="hero-budget-foot">
        <span class="amount-line">已用 <b>${formatMoney(summary.expenseCents)}</b> / 预算 <b>${formatMoney(summary.budgetCents)}</b></span>
        <span class="amount-line">${remaining}</span>
      </div>
    </div>`;
}

function statDeltaMarkup(value) {
  if (value == null) return '<span class="stat-change is-neutral">—</span>';
  if (Math.abs(value) < 0.05) return '<span class="stat-change is-neutral">持平</span>';
  const up = value > 0;
  return `<span class="stat-change ${up ? 'is-good' : 'is-bad'}">${up ? '+' : '−'}${Math.abs(value).toFixed(1)}%</span>`;
}

function statStripMarkup(summary) {
  const incomeFoot = summary.incomeDeltaPct == null
    ? '<span class="stat-change is-neutral">上月无收入对比</span>'
    : `${statDeltaMarkup(summary.incomeDeltaPct)}<span>较上月</span>`;
  const netFoot = `${summary.netDeltaPct == null ? '' : `${statDeltaMarkup(summary.netDeltaPct)}<span>较上月 ·</span>`}<span>储蓄率 ${formatPercent(summary.savingsRatePct)}</span>`;
  const dailyFoot = summary.elapsedDays > 0
    ? `<span>按已过 ${summary.elapsedDays} 天估算</span>`
    : '<span>本月尚未开始</span>';
  const netValue = `${summary.netCents < 0 ? '−' : ''}${formatMoney(Math.abs(summary.netCents))}`;
  return `
    <section class="stat-strip" aria-label="本月概况">
      <div class="stat">
        <span class="stat-label">本月收入</span>
        <strong class="stat-value">${formatMoney(summary.incomeCents)}</strong>
        <div class="stat-foot">${incomeFoot}</div>
      </div>
      <div class="stat">
        <span class="stat-label">可用结余</span>
        <strong class="stat-value">${netValue}</strong>
        <div class="stat-foot">${netFoot}</div>
      </div>
      <div class="stat">
        <span class="stat-label">日均支出</span>
        <strong class="stat-value">${summary.averageDailyCents == null ? '—' : formatMoney(summary.averageDailyCents)}</strong>
        <div class="stat-foot">${dailyFoot}</div>
      </div>
    </section>`;
}

function trendSectionMarkup(summary, now) {
  const hasChart = summary.expenseCents > 0 && summary.elapsedDays > 0;
  let body = '';
  if (hasChart) {
    body = buildTrendChartModel(ui.month, summary).html;
  } else {
    const future = summary.elapsedDays === 0;
    body = `
      <div class="empty-inline">
        <svg class="icon" aria-hidden="true"><use href="#ic-ledger"></use></svg>
        <p>${future ? '这个月还没有开始。' : '这个月还没有支出。'}</p>
        ${future ? '' : '<button type="button" class="text-btn" data-action="add-transaction">记一笔开始记录<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button>'}
      </div>`;
  }
  const key = hasChart
    ? `<div class="chart-key"><span class="key-item">累计支出</span>${summary.budgetCents > 0 ? '<span class="key-item is-budget">预算基准</span>' : ''}</div>`
    : '';
  return `
    <section class="trend-section" aria-labelledby="trend-title">
      <div class="section-head"><h2 id="trend-title">支出走势</h2>${key}</div>
      ${body}
    </section>`;
}

function niceCeil(value) {
  if (!Number.isFinite(value) || value <= 0) return 100000;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  let nice;
  if (fraction <= 1) nice = 1;
  else if (fraction <= 2) nice = 2;
  else if (fraction <= 2.5) nice = 2.5;
  else if (fraction <= 5) nice = 5;
  else nice = 10;
  return nice * 10 ** exponent;
}

function buildTrendChartModel(month, summary) {
  const buckets = expenseByDay(state, month);
  const days = buckets.length;
  const cumulative = [];
  let running = 0;
  for (const amount of buckets) {
    running += amount;
    cumulative.push(running);
  }
  const compact = window.innerWidth <= 640;
  lastChartCompact = compact;
  const W = compact ? 360 : 720;
  const H = compact ? 214 : 242;
  const pad = compact ? { left: 33, right: 7, top: 10, bottom: 22 } : { left: 46, right: 12, top: 10, bottom: 25 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const actualLast = Math.max(1, Math.min(days, summary.elapsedDays));
  const actual = cumulative.slice(0, actualLast);
  const maxActual = actual[actualLast - 1] || 0;
  const yMax = niceCeil(Math.max(maxActual, summary.budgetCents, 1));
  const x = (day) => pad.left + (day / days) * plotW;
  const y = (cents) => pad.top + (1 - cents / yMax) * plotH;
  const f = (value) => Number(value.toFixed(2));

  const grid = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const value = yMax * ratio;
    const gy = y(value);
    return `<line class="svg-grid-line" x1="${pad.left}" x2="${W - pad.right}" y1="${f(gy)}" y2="${f(gy)}"/>
      <text class="svg-axis-label" x="${pad.left - 7}" y="${f(gy + 3.2)}" text-anchor="end">${formatMoneyCompact(Math.round(value))}</text>`;
  }).join('');

  const xTickDays = compact
    ? [...new Set([1, Math.ceil(days / 2), days])]
    : [...new Set([1, Math.ceil(days / 4), Math.ceil(days / 2), Math.ceil((days * 3) / 4), days])];
  const xLabels = xTickDays.map((day) => `<text class="svg-axis-label" x="${f(x(day))}" y="${H - 6}" text-anchor="middle">${pad2(day)}</text>`).join('');

  const linePoints = [`${f(x(0))},${f(y(0))}`, ...actual.map((value, index) => `${f(x(index + 1))},${f(y(value))}`)];
  const linePath = `M${linePoints.join(' L')}`;
  const areaPath = `${linePath} L${f(x(actualLast))},${f(y(0))} L${f(x(0))},${f(y(0))} Z`;
  const idealPath = summary.budgetCents > 0 ? `M${f(x(0))},${f(y(0))} L${f(x(days))},${f(y(summary.budgetCents))}` : '';
  const lastValue = actual[actualLast - 1];

  const html = `
    <div class="trend-chart" id="trend-chart">
      <svg id="trend-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="累计支出走势图">
        <defs>
          <linearGradient id="trend-area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#9fd7f2" stop-opacity="0.2"/>
            <stop offset="72%" stop-color="#9fd7f2" stop-opacity="0.04"/>
            <stop offset="100%" stop-color="#9fd7f2" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${grid}
        ${xLabels}
        <path class="svg-actual-area" d="${areaPath}"/>
        ${idealPath ? `<path class="svg-ideal-line" d="${idealPath}"/>` : ''}
        <path class="svg-actual-line" d="${linePath}"/>
        <circle class="svg-end-dot" cx="${f(x(actualLast))}" cy="${f(y(lastValue))}" r="3.4" vector-effect="non-scaling-stroke"/>
        <line class="svg-hover-line" id="trend-hover-line" x1="0" x2="0" y1="${pad.top}" y2="${f(y(0))}" visibility="hidden"/>
        <circle class="svg-hover-dot" id="trend-hover-dot" cx="0" cy="0" r="4.2" visibility="hidden" vector-effect="non-scaling-stroke"/>
        <rect class="trend-hit" x="${pad.left}" y="${pad.top}" width="${f(plotW)}" height="${f(plotH)}" tabindex="0" role="slider" aria-label="逐日累计支出" aria-valuemin="1" aria-valuemax="${actualLast}" aria-valuenow="${actualLast}" aria-valuetext="第 ${actualLast} 天，累计支出 ${formatMoney(lastValue)}"/>
      </svg>
      <div class="chart-tooltip" id="trend-tooltip" hidden></div>
    </div>`;

  trendChartModel = { month, W, H, days, pad, plotW, plotH, actualLast, actual, budgetCents: summary.budgetCents, x, y };
  return { html };
}

function initTrendChart() {
  const model = trendChartModel;
  if (!model) return;
  const svg = document.getElementById('trend-svg');
  const hit = svg?.querySelector('.trend-hit');
  const tooltip = document.getElementById('trend-tooltip');
  const hoverLine = document.getElementById('trend-hover-line');
  const hoverDot = document.getElementById('trend-hover-dot');
  const container = document.getElementById('trend-chart');
  if (!svg || !hit || !tooltip || !hoverLine || !hoverDot || !container) return;
  let activeDay = model.actualLast;

  function showDay(day) {
    activeDay = Math.max(1, Math.min(model.actualLast, day));
    const value = model.actual[activeDay - 1];
    const cx = model.x(activeDay);
    const cy = model.y(value);
    hoverLine.setAttribute('x1', cx);
    hoverLine.setAttribute('x2', cx);
    hoverDot.setAttribute('cx', cx);
    hoverDot.setAttribute('cy', cy);
    hoverLine.setAttribute('visibility', 'visible');
    hoverDot.setAttribute('visibility', 'visible');
    const benchmark = model.budgetCents > 0 ? Math.round((model.budgetCents * activeDay) / model.days) : null;
    tooltip.innerHTML = `
      <strong>${model.month.replace('-', '.')}.${pad2(activeDay)}</strong>
      <div class="tt-row"><span>累计支出</span><b>${formatMoney(value)}</b></div>
      ${benchmark != null ? `<div class="tt-row is-budget"><span>预算基准</span><b>${formatMoney(benchmark)}</b></div>` : ''}`;
    tooltip.hidden = false;
    const svgRect = svg.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const left = svgRect.left - containerRect.left + (cx / model.W) * svgRect.width;
    const top = svgRect.top - containerRect.top + (cy / model.H) * svgRect.height;
    tooltip.style.left = `${Math.max(80, Math.min(svgRect.width - 80, left))}px`;
    tooltip.style.top = `${Math.max(34, top)}px`;
    hit.setAttribute('aria-valuenow', String(activeDay));
    hit.setAttribute('aria-valuetext', `第 ${activeDay} 天，累计支出 ${formatMoney(value)}`);
  }

  function hideTooltip() {
    if (tooltip.hidden) return;
    tooltip.hidden = true;
    hoverLine.setAttribute('visibility', 'hidden');
    hoverDot.setAttribute('visibility', 'hidden');
  }

  hit.addEventListener('pointermove', (event) => {
    const rect = svg.getBoundingClientRect();
    const viewX = ((event.clientX - rect.left) / rect.width) * model.W;
    const day = Math.round(((viewX - model.pad.left) / model.plotW) * model.days);
    showDay(day || 1);
  });
  hit.addEventListener('pointerleave', hideTooltip);
  hit.addEventListener('focus', () => showDay(activeDay));
  hit.addEventListener('blur', hideTooltip);
  hit.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') showDay(activeDay - 1);
    else if (event.key === 'ArrowRight') showDay(activeDay + 1);
    else if (event.key === 'Home') showDay(1);
    else showDay(model.actualLast);
  });
}

function glanceSectionMarkup(summary) {
  const glance = summary.statuses.filter((status) => status.budgetCents > 0)
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0)).slice(0, 4);
  if (glance.length === 0) {
    return `
      <aside class="glance-section" aria-labelledby="glance-title">
        <div class="section-head"><h2 id="glance-title">预算使用</h2></div>
        <div class="glance-empty">
          <p>还没有设置预算。</p>
          <button type="button" class="text-btn" data-action="edit-budgets">设置预算<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button>
        </div>
      </aside>`;
  }
  const rows = glance.map((status) => {
    const cls = status.status === 'over' ? 'is-over' : status.status === 'warn' ? 'is-warn' : '';
    const pct = formatPercent(status.pct);
    return `
      <div class="glance-row ${cls}">
        <div class="glance-top">
          <span class="glance-name">${status.label}</span><span class="glance-pct">${pct}</span>
          <span class="glance-amount">${formatMoney(status.spentCents)} <small>/ ${formatMoney(status.budgetCents)}</small></span>
        </div>
        ${barMarkup(status.pct, null, `${status.label}预算已用 ${pct}，${statusLabel(status.status, status.pct)}`)}
      </div>`;
  }).join('');
  return `
    <aside class="glance-section" aria-labelledby="glance-title">
      <div class="section-head"><h2 id="glance-title">预算使用</h2><a class="quiet-link" href="#/budget">全部预算<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></a></div>
      <div class="glance-list">${rows}</div>
    </aside>`;
}

function renderOverview(now) {
  const summary = summarizeMonth(state, ui.month, now);
  const parts = moneyParts(summary.expenseCents);
  const monthNumber = Number(ui.month.slice(5, 7));
  return `
    <div class="page page--overview">
      ${pageHead('总览')}
      ${demoStrip()}
      <section class="hero" aria-labelledby="hero-title">
        <span class="hero-watermark" aria-hidden="true">${monthNumber}</span>
        <div class="hero-main">
          <h2 class="hero-label" id="hero-title">本月支出</h2>
          <p class="hero-amount" role="img" aria-label="本月支出 ${formatMoney(summary.expenseCents)}">
            <span class="hero-currency" aria-hidden="true">¥</span><span class="hero-int" aria-hidden="true">${parts.whole}</span><span class="hero-dec" aria-hidden="true">.${parts.fraction}</span>
          </p>
          <div class="hero-change">${expenseChangeMarkup(summary)}</div>
        </div>
        <div class="hero-side">${heroBudgetMarkup(summary)}</div>
      </section>
      ${statStripMarkup(summary)}
      <div class="overview-sections">
        ${trendSectionMarkup(summary, now)}
        ${glanceSectionMarkup(summary)}
      </div>
    </div>`;
}

/* -------------------------------------------------------------------------- */
/* Ledger                                                                     */
/* -------------------------------------------------------------------------- */

function filteredTransactions() {
  let list = transactionsInMonth(state, ui.month);
  if (ui.filters.type !== 'all') list = list.filter((tx) => tx.type === ui.filters.type);
  const query = ui.filters.query.trim().toLowerCase();
  if (query) {
    list = list.filter((tx) => {
      const category = getCategory(tx.type, tx.category);
      const haystack = `${tx.note} ${category?.label || ''} ${paymentLabel(tx.payment)} ${tx.type === 'income' ? '收入' : '支出'}`.toLowerCase();
      return query.split(/\s+/).every((term) => haystack.includes(term));
    });
  }
  return sortByNewest(list);
}

function ledgerResultsMarkup() {
  const filtered = filteredTransactions();
  if (filtered.length === 0) {
    return `<div class="blank-inline"><p>没有找到匹配的记录。</p><button type="button" class="text-btn" data-action="reset-filters">清除筛选</button></div>`;
  }
  const totalExpense = filtered.filter((tx) => tx.type === 'expense').reduce((sum, tx) => sum + tx.amountCents, 0);
  const totalIncome = filtered.filter((tx) => tx.type === 'income').reduce((sum, tx) => sum + tx.amountCents, 0);
  const summary = `
    <div class="list-summary">
      <span><strong>${filtered.length}</strong> 笔</span>
      <span>支出 <strong>${formatMoney(totalExpense)}</strong></span>
      <span class="is-income">收入 <strong>${formatMoney(totalIncome)}</strong></span>
    </div>`;

  const display = filtered.slice(0, MAX_RENDERED_ROWS);
  const groups = new Map();
  for (const tx of display) {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  }

  const groupsHtml = [...groups.entries()].map(([date, items]) => {
    const dayExpense = items.filter((tx) => tx.type === 'expense').reduce((sum, tx) => sum + tx.amountCents, 0);
    const dayIncome = items.filter((tx) => tx.type === 'income').reduce((sum, tx) => sum + tx.amountCents, 0);
    const totals = [];
    if (dayExpense > 0) totals.push(`<span>支出 ${formatMoney(dayExpense)}</span>`);
    if (dayIncome > 0) totals.push(`<span class="is-income">收入 +${formatMoney(dayIncome)}</span>`);
    const rows = items.map((tx) => {
      const category = getCategory(tx.type, tx.category);
      const income = tx.type === 'income';
      const title = tx.note || category.label;
      return `<li>
        <div class="tx-row">
          ${categoryIcon(category)}
          <div class="tx-main">
            <span class="tx-note">${escapeHtml(title)}</span>
            <span class="tx-meta">${category.label} · ${paymentLabel(tx.payment)}</span>
          </div>
          <span class="tx-amount${income ? ' is-income' : ''}">${income ? '+' : '−'}${formatMoney(tx.amountCents)}</span>
          <div class="tx-actions">
            <button type="button" class="row-action" data-action="edit-tx" data-id="${escapeHtml(tx.id)}" aria-label="编辑：${escapeHtml(title)}" title="编辑"><svg class="icon" aria-hidden="true"><use href="#ic-edit"></use></svg></button>
            <button type="button" class="row-action is-danger" data-action="delete-tx" data-id="${escapeHtml(tx.id)}" aria-label="删除：${escapeHtml(title)}" title="删除"><svg class="icon" aria-hidden="true"><use href="#ic-trash"></use></svg></button>
          </div>
        </div>
      </li>`;
    }).join('');
    return `<section class="day-group" aria-label="${dayLabelCN(date)}">
      <div class="day-head"><h3>${dayLabelCN(date)}<span>${weekdayCN(date)}</span></h3><div class="day-total">${totals.join(' · ')}</div></div>
      <ul class="tx-list">${rows}</ul>
    </section>`;
  }).join('');

  const more = filtered.length > display.length
    ? `<p class="list-more">仅展示前 ${display.length} 条，请缩小搜索范围。</p>`
    : '';
  return summary + groupsHtml + more;
}

function syncLedgerFilterControls() {
  if (ui.route !== 'ledger') return;
  document.querySelectorAll('[data-action="set-type"]').forEach((button) => {
    const active = button.dataset.type === ui.filters.type;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const search = document.getElementById('ledger-search');
  if (search && search.value !== ui.filters.query) search.value = ui.filters.query;
  const results = document.getElementById('ledger-results');
  if (results) results.innerHTML = ledgerResultsMarkup();
}

function refreshLedgerResults() {
  const results = document.getElementById('ledger-results');
  if (results) results.innerHTML = ledgerResultsMarkup();
}

function setLedgerType(type) {
  if (!['all', 'expense', 'income'].includes(type)) return;
  ui.filters.type = type;
  syncLedgerFilterControls();
}

function resetLedgerFilters() {
  ui.filters = DEFAULT_FILTERS();
  syncLedgerFilterControls();
  document.getElementById('ledger-search')?.focus();
}

function renderLedger(now) {
  const monthTx = transactionsInMonth(state, ui.month);
  const countExpense = monthTx.filter((tx) => tx.type === 'expense').length;
  const countIncome = monthTx.filter((tx) => tx.type === 'income').length;
  const type = ui.filters.type;
  let body;
  if (monthTx.length === 0) {
    body = `
      <div class="blank-state">
        <svg class="icon" aria-hidden="true"><use href="#ic-ledger"></use></svg>
        <h2>这个月还没有记录</h2>
        <p>从一笔简单的收支开始。</p>
        <button type="button" class="btn btn-primary" data-action="add-transaction">记一笔</button>
      </div>`;
  } else {
    body = `
      <section aria-label="月度明细">
        <div class="ledger-controls">
          <div class="type-tabs" role="group" aria-label="按收支类型筛选">
            <button type="button" class="type-tab${type === 'all' ? ' is-active' : ''}" data-action="set-type" data-type="all" aria-pressed="${type === 'all'}">全部<span class="count">${monthTx.length}</span></button>
            <button type="button" class="type-tab${type === 'expense' ? ' is-active' : ''}" data-action="set-type" data-type="expense" aria-pressed="${type === 'expense'}">支出<span class="count">${countExpense}</span></button>
            <button type="button" class="type-tab${type === 'income' ? ' is-active' : ''}" data-action="set-type" data-type="income" aria-pressed="${type === 'income'}">收入<span class="count">${countIncome}</span></button>
          </div>
          <label class="search-box">
            <span class="sr-only">搜索明细</span>
            <svg class="icon" aria-hidden="true"><use href="#ic-search"></use></svg>
            <input type="search" id="ledger-search" placeholder="搜索备注或分类…" value="${escapeHtml(ui.filters.query)}" autocomplete="off" spellcheck="false" maxlength="60">
          </label>
        </div>
        <div id="ledger-results">${ledgerResultsMarkup()}</div>
      </section>`;
  }
  return `
    <div class="page page--ledger">
      ${pageHead('明细', `<p class="page-meta">${monthTx.length} 笔记录</p>`)}
      ${demoStrip()}
      ${body}
    </div>`;
}

/* -------------------------------------------------------------------------- */
/* Budget                                                                     */
/* -------------------------------------------------------------------------- */

function budgetMessage(summary) {
  if (summary.budgetCents <= 0) {
    return { tone: 'is-muted', text: '还没有设置预算，设定各分类额度后即可查看使用进度。' };
  }
  if (summary.elapsedDays === 0) return { tone: 'is-muted', text: '这个月还没有开始。' };
  const usage = summary.usagePct;
  if (usage > 100) return { tone: 'is-over', text: `本月支出已超出预算 ${formatMoney(-summary.remainingCents)}。` };
  if (usage >= 80) {
    return { tone: 'is-warn', text: summary.remainingCents === 0 ? '预算额度已用尽。' : `预算已用 ${formatPercent(usage)}，剩余 ${formatMoney(summary.remainingCents)}。` };
  }
  const lead = usage - summary.timePct;
  if (lead > 8) return { tone: 'is-warn', text: `支出进度快于时间进度 ${lead.toFixed(1)} 个百分点。` };
  if (lead < -8) return { tone: '', text: `支出进度慢于时间进度 ${Math.abs(lead).toFixed(1)} 个百分点，节奏从容。` };
  return { tone: '', text: '支出进度与时间进度基本同步。' };
}

function budgetBannerMarkup(summary) {
  const parts = moneyParts(summary.budgetCents);
  const msg = budgetMessage(summary);
  if (summary.budgetCents <= 0) {
    return `
      <section class="hero budget-banner" aria-label="本月预算总览">
        <span class="hero-watermark" aria-hidden="true">%</span>
        <div class="hero-main">
          <p class="hero-label">本月预算</p>
          <p class="hero-amount" role="img" aria-label="本月预算总额度 ¥0.00"><span class="hero-currency" aria-hidden="true">¥</span><span class="hero-int" aria-hidden="true">0</span><span class="hero-dec" aria-hidden="true">.00</span></p>
          <div class="hero-change"><span>尚未设置预算</span></div>
        </div>
        <div class="hero-side">
          <div class="hero-budget is-unset">
            <div class="hero-budget-top"><span>预算进度</span><strong>未设置</strong></div>
            <p class="hero-budget-note">设好每个分类的额度后，这里会显示已用比例和剩余额度。</p>
          </div>
        </div>
      </section>`;
  }
  const tone = budgetTone(summary.usagePct);
  const remaining = summary.remainingCents >= 0 ? `剩余 ${formatMoney(summary.remainingCents)}` : `超出 ${formatMoney(-summary.remainingCents)}`;
  return `
    <section class="hero budget-banner" aria-label="本月预算总览">
      <span class="hero-watermark" aria-hidden="true">%</span>
      <div class="hero-main">
        <p class="hero-label">本月预算</p>
        <p class="hero-amount" role="img" aria-label="本月预算总额度 ${formatMoney(summary.budgetCents)}">
          <span class="hero-currency" aria-hidden="true">¥</span><span class="hero-int" aria-hidden="true">${parts.whole}</span><span class="hero-dec" aria-hidden="true">.${parts.fraction}</span>
        </p>
        <div class="hero-change"><span>已用 ${formatMoney(summary.expenseCents)}</span><span>${remaining}</span></div>
      </div>
      <div class="hero-side">
        <div class="hero-budget ${tone}">
          <div class="hero-budget-top"><span>预算已用</span><strong>${formatPercent(summary.usagePct)}</strong></div>
          ${barMarkup(summary.usagePct, summary.timePct, `预算已用 ${formatPercent(summary.usagePct)}，时间进度 ${formatPercent(summary.timePct)}`)}
          <div class="hero-budget-foot">
            <span class="amount-line">时间进度 ${formatPercent(summary.timePct)}</span>
            <span class="amount-line">已过 ${summary.elapsedDays} / ${summary.daysInMonth} 天</span>
          </div>
          <p class="budget-message ${msg.tone}">${msg.text}</p>
        </div>
      </div>
    </section>`;
}

function budgetRemainingLabel(status) {
  if (status.status === 'unset') return '未设上限';
  if (status.status === 'over') return `超出 ${formatMoney(-status.remainingCents)}`;
  if (status.remainingCents === 0) return '额度用尽';
  return `剩余 ${formatMoney(status.remainingCents)}`;
}

function renderBudgetRow(status) {
  const cls = status.status === 'warn' ? 'is-warn' : status.status === 'over' ? 'is-over' : status.status === 'unset' ? 'is-unset' : '';
  const pct = status.pct == null ? '—' : formatPercent(status.pct);
  const stateText = status.status === 'warn' || status.status === 'over' || status.status === 'unset' ? statusLabel(status.status, status.pct) : '';
  const width = status.pct == null ? 0 : Math.min(100, status.pct);
  return `
    <button type="button" class="budget-row ${cls}" data-action="edit-budgets" data-focus="${status.id}" aria-label="调整${status.label}预算，${statusLabel(status.status, status.pct)}，已用 ${status.pct == null ? '未设置' : formatPercent(status.pct)}">
      <span class="budget-row-top">
        <span class="budget-name">${status.label}</span>${stateText ? `<span class="budget-state">${stateText}</span>` : ''}
        <span class="budget-amount">${formatMoney(status.spentCents)} <small>/ ${status.budgetCents > 0 ? formatMoney(status.budgetCents) : '未设置'}</small></span>
      </span>
      <span class="bar" aria-hidden="true"><span class="bar-fill" style="width:${width.toFixed(1)}%"></span></span>
      <span class="budget-row-foot"><span>${budgetRemainingLabel(status)}</span><span class="budget-row-pct">${pct}</span></span>
    </button>`;
}

function renderBudget(now) {
  const summary = summarizeMonth(state, ui.month, now);
  const configured = summary.budgetCents > 0;
  return `
    <div class="page page--budget">
      ${pageHead('预算', `<button type="button" class="btn btn-line" data-action="edit-budgets">${configured ? '调整预算' : '设置预算'}</button>`)}
      ${demoStrip()}
      ${budgetBannerMarkup(summary)}
      <div class="section-head" style="margin-top:38px">
        <h2>分类预算</h2><span class="section-note">达到 80% 会提醒 · 点击一行可调整</span>
      </div>
      <div class="budget-list">${summary.statuses.map(renderBudgetRow).join('')}</div>
      <p class="budget-footnote">预算按月沿用；调整后各月统一按新额度计算，历史流水不会被修改。</p>
    </div>`;
}

/* -------------------------------------------------------------------------- */
/* Data                                                                       */
/* -------------------------------------------------------------------------- */

function renderData() {
  const bytes = new Blob([JSON.stringify(state)]).size;
  const isEmpty = state.transactions.length === 0 && totalBudgetCents(state) === 0;
  const lastExport = state.lastExportAt ? formatDateDot(state.lastExportAt) : '尚未导出';
  return `
    <div class="page page--data">
      ${pageHead('数据')}
      ${demoStrip()}
      <div class="settings">
        <section class="settings-section">
          <h2>本地存储</h2>
          <p class="settings-lead">所有记录只保存在这个浏览器中，不会上传。当前共 <strong>${state.transactions.length} 笔</strong>流水，占用约 <strong>${formatFileSize(bytes)}</strong>。</p>
          <p class="settings-note">清除浏览器站点数据、更换设备或使用无痕窗口都可能导致账本丢失，请定期导出备份。</p>
        </section>

        <section class="settings-section">
          <div class="settings-title-row"><h2>备份</h2><span class="settings-meta">上次导出：${lastExport}</span></div>
          <div class="setting-list">
            <div class="setting-row">
              <div><h3>导出完整备份</h3><p>保存为 JSON 文件，包含全部流水与预算，可以重新导入恢复。</p></div>
              <button type="button" class="btn btn-line" data-action="export-json">导出 JSON</button>
            </div>
            <div class="setting-row">
              <div><h3>导出明细表</h3><p>CSV 格式，可以用 Excel 等表格软件打开。</p></div>
              <button type="button" class="btn btn-line" data-action="export-csv">导出 CSV</button>
            </div>
            <div class="setting-row">
              <div><h3>导入备份</h3><p>从之前的 JSON 备份恢复，会替换当前账本。</p></div>
              <button type="button" class="btn btn-line" data-action="import-backup">选择文件</button>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <h2>重置</h2>
          <div class="setting-list">
            ${state.isDemo
              ? `<div class="setting-row"><div><h3>开始正式记账</h3><p>清除演示数据，得到一张空白账本。</p></div><button type="button" class="btn btn-soft" data-action="clear-demo">清空演示</button></div>`
              : `<div class="setting-row"><div><h3>看看演示效果</h3><p>载入一份样例账本，会替换当前内容。</p></div><button type="button" class="btn btn-soft" data-action="restore-demo">载入演示</button></div>`}
            <div class="setting-row">
              <div><h3>清空全部数据</h3><p>删除所有流水和预算，无法撤销。</p></div>
              <button type="button" class="btn btn-danger-line" data-action="clear-all"${isEmpty ? ' disabled' : ''}>清空全部</button>
            </div>
          </div>
        </section>
      </div>
    </div>`;
}

/* -------------------------------------------------------------------------- */
/* Transaction editor                                                         */
/* -------------------------------------------------------------------------- */

function defaultDateForMonth() {
  const now = new Date();
  const today = todayISO(now);
  if (ui.month === currentMonth(now)) return today;
  const day = Math.min(Number(today.slice(8, 10)), monthDays(ui.month));
  return `${ui.month}-${pad2(day)}`;
}

function fillPaymentOptions() {
  els.txPayment.innerHTML = PAYMENT_METHODS.map((method) => `<option value="${method.id}">${method.label}</option>`).join('');
}

function renderTxPicker(type, selectedId) {
  const categories = categoriesFor(type);
  const selected = categories.some((category) => category.id === selectedId) ? selectedId : categories[0].id;
  els.txCategory.value = selected;
  els.txCategoryPicker.innerHTML = categories.map((category) => `
    <button type="button" class="cat-option${category.id === selected ? ' is-selected' : ''}" data-tx-category="${category.id}" aria-pressed="${category.id === selected}">
      <svg class="icon" aria-hidden="true"><use href="#ic-${category.icon}"></use></svg><span>${category.label}</span>
    </button>`).join('');
  return selected;
}

function setTxType(type) {
  if (type !== 'expense' && type !== 'income') return;
  els.txType.value = type;
  document.querySelectorAll('[data-tx-type]').forEach((button) => {
    const active = button.dataset.txType === type;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const current = els.txCategory.value;
  const valid = categoriesFor(type).some((category) => category.id === current);
  renderTxPicker(type, valid ? current : categoriesFor(type)[0].id);
}

function setTxVisibleError(message) {
  els.txError.textContent = message || '';
  els.txError.hidden = !message;
}

function openTxDialog(id = null) {
  editingId = null;
  fillPaymentOptions();
  if (id) {
    const tx = state.transactions.find((item) => item.id === id);
    if (!tx) {
      showToast('这条记录已经不存在了。', 'error');
      return;
    }
    editingId = tx.id;
    els.txDialogTitle.textContent = '编辑记录';
    els.txSubmitLabel.textContent = '保存修改';
    els.txAmount.value = centsToInput(tx.amountCents);
    els.txDate.value = tx.date;
    els.txNote.value = tx.note || '';
    els.txPayment.value = PAYMENT_METHODS.some((method) => method.id === tx.payment) ? tx.payment : 'other';
    setTxType(tx.type);
    renderTxPicker(tx.type, tx.category);
  } else {
    els.txDialogTitle.textContent = '记一笔';
    els.txSubmitLabel.textContent = '保存';
    els.txAmount.value = '';
    els.txDate.value = defaultDateForMonth();
    els.txNote.value = '';
    els.txPayment.value = 'wechat';
    setTxType('expense');
  }
  setTxVisibleError('');
  els.txAmount.removeAttribute('aria-invalid');
  els.txDate.removeAttribute('aria-invalid');
  els.txDialog.showModal();
  window.requestAnimationFrame(() => {
    els.txAmount.focus({ preventScroll: true });
    if (!id) els.txAmount.select();
  });
}

function handleTxSubmit(event) {
  event.preventDefault();
  setTxVisibleError('');
  els.txAmount.removeAttribute('aria-invalid');
  els.txDate.removeAttribute('aria-invalid');

  const type = els.txType.value === 'income' ? 'income' : 'expense';
  const cents = parseAmountToCents(els.txAmount.value);
  const date = els.txDate.value;
  const category = els.txCategory.value;
  const payment = PAYMENT_METHODS.some((method) => method.id === els.txPayment.value) ? els.txPayment.value : 'other';
  const note = els.txNote.value.trim().slice(0, 80);

  if (cents == null) {
    setTxVisibleError('请输入有效金额，最多保留两位小数。');
    els.txAmount.setAttribute('aria-invalid', 'true');
    els.txAmount.focus();
    return;
  }
  if (!isDateISO(date)) {
    setTxVisibleError('请选择有效日期。');
    els.txDate.setAttribute('aria-invalid', 'true');
    els.txDate.focus();
    return;
  }
  if (!getCategory(type, category)) {
    setTxVisibleError('请选择一个分类。');
    document.querySelector('.cat-option.is-selected')?.focus();
    return;
  }

  const draft = structuredClone(state);
  let message;
  const previousMonth = ui.month;
  if (editingId) {
    const index = draft.transactions.findIndex((item) => item.id === editingId);
    if (index < 0) {
      setTxVisibleError('这条记录已经不存在了，请关闭窗口后重试。');
      return;
    }
    draft.transactions[index] = { ...draft.transactions[index], type, amountCents: cents, category, date, note, payment };
    message = '记录已更新';
  } else {
    draft.transactions.push({ id: generateId(), type, amountCents: cents, category, date, note, payment, createdAt: new Date().toISOString() });
    message = type === 'expense' ? `已记录支出 ${formatMoney(cents)}` : `已记录收入 ${formatMoney(cents)}`;
  }

  ui.month = date.slice(0, 7);
  if (!commit(draft, { message, kind: 'success' })) {
    ui.month = previousMonth;
    return;
  }
  updateChrome();
  els.txDialog.close();
  editingId = null;
}

/* -------------------------------------------------------------------------- */
/* Budget editor                                                              */
/* -------------------------------------------------------------------------- */

function parseBudgetInput(raw) {
  const cleaned = String(raw ?? '').trim().replace(/[¥￥,\s]/g, '');
  if (!cleaned) return 0;
  if (/^0+(?:\.0{1,2})?$/.test(cleaned)) return 0;
  return parseAmountToCents(cleaned);
}

function openBudgetDialog(focusId = null) {
  els.budgetFields.innerHTML = EXPENSE_CATEGORIES.map((category) => `
    <label class="budget-field" for="budget-input-${category.id}">
      <span class="budget-field-name">${category.label}</span>
      <span class="budget-input-wrap"><span aria-hidden="true">¥</span><input id="budget-input-${category.id}" data-budget-input="${category.id}" type="text" inputmode="decimal" autocomplete="off" placeholder="未设置" maxlength="14" value="${escapeHtml(centsToBudgetInput(state.budgets[category.id] || 0))}" aria-label="${category.label}预算"></span>
    </label>`).join('');
  els.budgetError.hidden = true;
  els.budgetError.textContent = '';
  updateBudgetPreview();
  els.budgetDialog.showModal();
  const focus = focusId ? document.getElementById(`budget-input-${focusId}`) : document.getElementById('budget-input-food');
  window.requestAnimationFrame(() => {
    focus?.focus({ preventScroll: true });
    focus?.select();
  });
}

function updateBudgetPreview() {
  let total = 0;
  let invalid = false;
  els.budgetFields.querySelectorAll('[data-budget-input]').forEach((input) => {
    const cents = parseBudgetInput(input.value);
    if (cents == null) invalid = true;
    else total += cents;
  });
  els.budgetPreview.textContent = invalid ? `${formatMoney(total)} +` : formatMoney(total);
  return { total, invalid };
}

function handleBudgetSubmit(event) {
  event.preventDefault();
  els.budgetError.hidden = true;
  els.budgetError.textContent = '';
  const budgets = {};
  let invalidInput = null;
  let invalidLabel = '';
  for (const category of EXPENSE_CATEGORIES) {
    const input = document.getElementById(`budget-input-${category.id}`);
    const cents = parseBudgetInput(input?.value ?? '');
    if (cents == null) {
      invalidInput = input;
      invalidLabel = category.label;
      input?.setAttribute('aria-invalid', 'true');
      break;
    }
    budgets[category.id] = cents;
  }
  if (invalidInput) {
    els.budgetError.textContent = `「${invalidLabel}」的预算格式不正确：请输入不小于 0 的金额，最多两位小数，或留空。`;
    els.budgetError.hidden = false;
    invalidInput.focus();
    return;
  }
  const draft = structuredClone(state);
  draft.budgets = budgets;
  if (!commit(draft, { message: '预算已更新', kind: 'success' })) return;
  els.budgetDialog.close();
}

/* -------------------------------------------------------------------------- */
/* Ledger actions and files                                                   */
/* -------------------------------------------------------------------------- */

async function deleteTransaction(id) {
  const tx = state.transactions.find((item) => item.id === id);
  if (!tx) return;
  const category = getCategory(tx.type, tx.category);
  const title = tx.note || category.label;
  const ok = await askConfirm({
    title: '删除这条记录？',
    message: `「${title}」\n${tx.date} · ${category.label} · ${formatMoney(tx.amountCents)}\n\n删除后可以在通知里点击「撤销」恢复。`,
    confirmLabel: '删除',
    danger: true,
  });
  if (!ok) return;
  const snapshot = structuredClone(tx);
  const draft = structuredClone(state);
  draft.transactions = draft.transactions.filter((item) => item.id !== id);
  if (!commit(draft)) return;
  showToast(`已删除：${title}`, 'info', {
    duration: 6500,
    undo: {
      label: '撤销',
      run: () => {
        if (state.transactions.some((item) => item.id === snapshot.id)) return;
        const rollback = structuredClone(state);
        rollback.transactions.push(snapshot);
        if (commit(rollback, { message: '已恢复', kind: 'success' })) updateChrome();
      },
    },
  });
}

async function clearDemoLedger() {
  const ok = await askConfirm({
    title: '清空演示数据？',
    message: '将移除全部演示流水，并将各分类预算归零，得到一张空白账本。\n\n此操作无法撤销。',
    confirmLabel: '清空并开始',
    danger: true,
  });
  if (!ok) return;
  resetUiAfterLedgerSwap();
  updateChrome();
  commit(createEmptyState(new Date()), { message: '已清空演示数据，可以开始记账了。', kind: 'success' });
}

async function restoreDemoLedger() {
  const ok = await askConfirm({
    title: '载入演示数据？',
    message: '会载入当前月及上月的样例流水与预算，用于预览完整效果。\n\n这会替换当前浏览器里的全部流水和预算，无法撤销。',
    confirmLabel: '载入演示',
    danger: true,
  });
  if (!ok) return;
  resetUiAfterLedgerSwap();
  updateChrome();
  commit(createDemoState(new Date()), { message: '演示数据已载入。', kind: 'success' });
}

async function clearAllLedger() {
  if (state.transactions.length === 0 && totalBudgetCents(state) === 0) return;
  const ok = await askConfirm({
    title: '清空全部数据？',
    message: `将永久删除 ${state.transactions.length} 条流水和所有分类预算。\n\n此操作无法撤销，建议先导出 JSON 备份。`,
    confirmLabel: '全部清空',
    danger: true,
  });
  if (!ok) return;
  resetUiAfterLedgerSwap();
  updateChrome();
  commit(createEmptyState(new Date()), { message: '全部数据已清空。', kind: 'success' });
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function exportJson() {
  const now = new Date();
  const payload = buildBackup(state, now);
  downloadBlob(`daily-ledger-backup-${fileStamp(now)}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }));
  const draft = structuredClone(state);
  draft.lastExportAt = now.toISOString();
  commit(draft, { message: '完整备份已导出', kind: 'success' });
}

function exportCsv() {
  const now = new Date();
  downloadBlob(`daily-ledger-transactions-${fileStamp(now)}.csv`, new Blob([`\uFEFF${toCSV(state)}`], { type: 'text/csv;charset=utf-8' }));
  showToast('明细表已导出', 'success');
}

async function handleImportFile() {
  const file = els.importFile.files?.[0];
  els.importFile.value = '';
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    showToast('备份文件超过 8 MB，请确认选择了正确的 JSON 备份。', 'error', { duration: 5000 });
    return;
  }
  let text;
  try {
    text = await file.text();
  } catch {
    showToast('读取备份文件失败，请重试。', 'error');
    return;
  }
  let imported;
  try {
    imported = parseImport(text, new Date());
  } catch (error) {
    showToast(`导入失败：${error.message}`, 'error', { duration: 6000 });
    return;
  }
  const ok = await askConfirm({
    title: '用备份替换当前账本？',
    message: `这份备份包含 ${imported.transactions.length} 条流水。\n\n导入会替换当前浏览器里的全部内容，无法撤销。`,
    confirmLabel: '导入并替换',
    danger: false,
  });
  if (!ok) return;
  const latestMonth = imported.transactions.map((tx) => tx.date.slice(0, 7)).sort().at(-1);
  resetUiAfterLedgerSwap();
  if (latestMonth) ui.month = latestMonth;
  updateChrome();
  commit(imported, { message: `已导入 ${imported.transactions.length} 条流水`, kind: 'success' });
}

/* -------------------------------------------------------------------------- */
/* Events                                                                     */
/* -------------------------------------------------------------------------- */

async function handleAction(element) {
  switch (element.dataset.action) {
    case 'prev-month': {
      const next = shiftMonth(ui.month, -1);
      if (next >= '1900-01') goToMonth(next);
      break;
    }
    case 'next-month': {
      const next = shiftMonth(ui.month, 1);
      if (next <= currentMonth(new Date())) goToMonth(next);
      break;
    }
    case 'go-current-month':
      goToMonth(currentMonth(new Date()));
      break;
    case 'add-transaction':
      openTxDialog(null);
      break;
    case 'edit-tx':
      openTxDialog(element.dataset.id);
      break;
    case 'delete-tx':
      await deleteTransaction(element.dataset.id);
      break;
    case 'edit-budgets':
      openBudgetDialog(element.dataset.focus || null);
      break;
    case 'set-type':
      setLedgerType(element.dataset.type);
      break;
    case 'reset-filters':
      resetLedgerFilters();
      break;
    case 'export-json':
      exportJson();
      break;
    case 'export-csv':
      exportCsv();
      break;
    case 'import-backup':
      els.importFile.value = '';
      els.importFile.click();
      break;
    case 'clear-demo':
      await clearDemoLedger();
      break;
    case 'restore-demo':
      await restoreDemoLedger();
      break;
    case 'clear-all':
      await clearAllLedger();
      break;
    default:
      break;
  }
}

function wireEvents() {
  document.addEventListener('click', (event) => {
    const closer = event.target.closest('[data-close-dialog]');
    if (closer) {
      document.getElementById(closer.dataset.closeDialog)?.close();
      return;
    }
    const typeButton = event.target.closest('[data-tx-type]');
    if (typeButton) {
      setTxType(typeButton.dataset.txType);
      setTxVisibleError('');
      return;
    }
    const categoryButton = event.target.closest('[data-tx-category]');
    if (categoryButton) {
      els.txCategory.value = categoryButton.dataset.txCategory;
      els.txCategoryPicker.querySelectorAll('[data-tx-category]').forEach((button) => {
        const selected = button.dataset.txCategory === els.txCategory.value;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      setTxVisibleError('');
      return;
    }
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    event.preventDefault();
    handleAction(actionElement).catch((error) => {
      console.error(error);
      showToast(`操作未完成：${error?.message || '发生未知错误'}`, 'error');
    });
  });

  els.main.addEventListener('input', (event) => {
    if (event.target.id !== 'ledger-search') return;
    ui.filters.query = event.target.value;
    refreshLedgerResults();
  });

  els.txForm.addEventListener('submit', handleTxSubmit);
  els.txForm.addEventListener('input', (event) => {
    if (event.target === els.txAmount || event.target === els.txDate) {
      event.target.removeAttribute('aria-invalid');
      setTxVisibleError('');
    }
  });
  els.txDialog.addEventListener('close', () => {
    editingId = null;
    setTxVisibleError('');
  });

  els.budgetForm.addEventListener('submit', handleBudgetSubmit);
  els.budgetFields.addEventListener('input', (event) => {
    if (!event.target.matches('[data-budget-input]')) return;
    event.target.removeAttribute('aria-invalid');
    els.budgetError.hidden = true;
    updateBudgetPreview();
  });
  els.budgetDialog.addEventListener('close', () => { els.budgetError.hidden = true; });

  [els.txDialog, els.budgetDialog, els.confirmDialog].forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close('dismiss');
    });
  });

  els.confirmForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const resolve = confirmResolver;
    confirmResolver = null;
    els.confirmDialog.close('confirmed');
    if (resolve) resolve(true);
  });
  els.confirmCancel.addEventListener('click', () => els.confirmDialog.close('cancel'));
  els.confirmDialog.addEventListener('close', () => {
    if (confirmResolver) {
      const resolve = confirmResolver;
      confirmResolver = null;
      resolve(false);
    }
  });

  els.importFile.addEventListener('change', () => {
    handleImportFile().catch((error) => {
      console.error(error);
      showToast(`导入未完成：${error?.message || '未知错误'}`, 'error');
    });
  });

  window.addEventListener('hashchange', () => {
    ui.route = routeFromHash();
    updateChrome();
    window.scrollTo({ top: 0, behavior: 'auto' });
    renderPage();
    els.main.focus({ preventScroll: true });
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (ui.route !== 'overview') return;
      const compact = window.innerWidth <= 640;
      if (compact !== lastChartCompact) renderPage();
    }, 160);
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline caching is an enhancement */ });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

function buildNavigation() {
  els.primaryNav.innerHTML = NAV_ITEMS.map((item) => `<a class="nav-link" href="#/${item.route}" data-route="${item.route}">${item.label}</a>`).join('');
  els.mobileNav.innerHTML = NAV_ITEMS.map((item) => `<a href="#/${item.route}" data-route="${item.route}"><svg class="icon" aria-hidden="true"><use href="#ic-${item.icon}"></use></svg><span>${item.label}</span></a>`).join('');
}

state = loadState();
ui = loadUi();
buildNavigation();
fillPaymentOptions();
wireEvents();
updateChrome();
renderPage();
registerServiceWorker();
if (bootNotice) window.setTimeout(() => showToast(bootNotice, 'error', { duration: 6500 }), 120);
