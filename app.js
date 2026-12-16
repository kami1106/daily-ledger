/*
 * DEEPBLUE LEDGER — app.js
 * Rendering, interactions and browser-local persistence.
 */

import {
  APP_NAME, STORAGE_KEY, UI_KEY, ROUTES,
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS,
  getCategory, categoriesFor, paymentLabel,
  currentMonth, todayISO, isMonthKey, isDateISO, monthDays, shiftMonth, monthCode, weekdayCN, shortDate,
  formatMoney, formatMoneyCompact, formatPercent, centsToInput, centsToBudgetInput, parseAmountToCents,
  formatFileSize, generateId,
  summarizeMonth, categoryBreakdown, collapseBreakdown, budgetStatuses, transactionsInMonth, sortByNewest,
  expenseByDay, totalBudgetCents,
  createEmptyState, createDemoState, normalizeState, parseImport, buildBackup, toCSV,
} from './core.js';

const NAV_ITEMS = [
  { route: 'overview', num: '01', label: '总览', en: 'OVERVIEW', icon: 'overview' },
  { route: 'ledger', num: '02', label: '流水', en: 'LEDGER', icon: 'ledger' },
  { route: 'budget', num: '03', label: '预算', en: 'BUDGET', icon: 'budget' },
  { route: 'data', num: '04', label: '数据', en: 'DATA VAULT', icon: 'data' },
];

const ROUTE_META = {
  overview: { code: 'DECK_01', label: 'OVERVIEW', title: '终端总览', headingEn: 'OVERVIEW' },
  ledger: { code: 'DECK_02', label: 'LEDGER', title: '流水档案', headingEn: 'LEDGER' },
  budget: { code: 'DECK_03', label: 'BUDGET', title: '预算控制', headingEn: 'BUDGET' },
  data: { code: 'DECK_04', label: 'DATA VAULT', title: '数据保险库', headingEn: 'DATA VAULT' },
};

const MONTH_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MAX_RENDERED_ROWS = 300;
const DEFAULT_FILTERS = () => ({ query: '', type: 'all', category: 'all', sort: 'date_desc' });

const els = {
  main: document.getElementById('main'),
  primaryNav: document.getElementById('primary-nav'),
  mobileNav: document.getElementById('mobile-nav'),
  topbarCode: document.getElementById('topbar-code'),
  topbarLabel: document.getElementById('topbar-label'),
  monthMain: document.getElementById('month-main'),
  monthSub: document.getElementById('month-sub'),
  monthReturn: document.getElementById('month-return'),
  prevMonth: document.querySelector('[data-action="prev-month"]'),
  nextMonth: document.getElementById('next-month'),
  privacyToggle: document.getElementById('privacy-toggle'),
  privacyUse: document.getElementById('privacy-icon-use'),
  txDialog: document.getElementById('tx-dialog'),
  txForm: document.getElementById('tx-form'),
  txDialogCode: document.getElementById('tx-dialog-code'),
  txDialogTitle: document.getElementById('tx-dialog-title'),
  txType: document.getElementById('tx-type'),
  txAmount: document.getElementById('tx-amount'),
  txCategory: document.getElementById('tx-category'),
  txCategoryPicker: document.getElementById('tx-category-picker'),
  txDate: document.getElementById('tx-date'),
  txPayment: document.getElementById('tx-payment'),
  txNote: document.getElementById('tx-note'),
  txNoteCount: document.getElementById('tx-note-count'),
  txError: document.getElementById('tx-form-error'),
  txSubmitLabel: document.getElementById('tx-submit-label'),
  txSubmit: document.getElementById('tx-submit'),
  budgetDialog: document.getElementById('budget-dialog'),
  budgetForm: document.getElementById('budget-form'),
  budgetFields: document.getElementById('budget-fields'),
  budgetError: document.getElementById('budget-form-error'),
  budgetPreview: document.getElementById('budget-total-preview'),
  confirmDialog: document.getElementById('confirm-dialog'),
  confirmForm: document.getElementById('confirm-form'),
  confirmCode: document.getElementById('confirm-code'),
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
/* Basic helpers                                                              */
/* -------------------------------------------------------------------------- */

const pad2 = (value) => String(value).padStart(2, '0');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function routeFromHash() {
  const match = window.location.hash.match(/^#\/([a-z]+)/);
  return match && ROUTES.includes(match[1]) ? match[1] : 'overview';
}

function formatMonthRange(month) {
  const days = monthDays(month);
  const [year, m] = month.split('-');
  return `${year}.${m}.01 — ${m}.${pad2(days)}`;
}

function formatDateDot(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

function formatClock(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function fileStamp(date = new Date()) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

function moneyParts(cents) {
  const rounded = Math.round(Number(cents) || 0);
  const text = formatMoney(Math.abs(rounded), { symbol: false });
  const [whole, fraction] = text.split('.');
  return { sign: rounded < 0 ? '−' : '', whole, fraction };
}

function categoryBadge(category, small = false) {
  return `<span class="cat-badge${small ? ' cat-badge--sm' : ''}" style="--cat:${category.color}" aria-hidden="true"><svg class="icon"><use href="#ic-${category.icon}"></use></svg></span>`;
}

function statusLabel(status, pct = null) {
  if (status === 'over') return '超出预算';
  if (status === 'warn') return pct != null && pct >= 100 ? '额度用尽' : '接近上限';
  if (status === 'ok') return '正常';
  return '未设额度';
}

function signalFor(summary) {
  if (summary.usagePct == null) return { tone: 'neutral', label: '未设预算' };
  if (summary.transactionCount === 0) return { tone: 'neutral', label: '暂无流水' };
  if (summary.usagePct > 100) return { tone: 'over', label: '预算超支' };
  if (summary.usagePct >= 80) return { tone: 'warn', label: '接近上限' };
  return { tone: 'ok', label: '预算可控' };
}

function toneClass(tone) {
  // Callers concatenate this into class="..." strings, so keep the leading space.
  return tone === 'ok' ? '' : ` is-${tone}`;
}

function moneyText(cents) {
  return `<span class="sensitive">${formatMoney(cents)}</span>`;
}

/* -------------------------------------------------------------------------- */
/* Dial and delta primitives                                                  */
/* -------------------------------------------------------------------------- */

function dialMarkup(pct, { label = '预算使用率', sub = 'UTILIZATION', large = false } = {}) {
  const tone = pct == null ? 'neutral' : pct > 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
  const clamped = Math.max(0, Math.min(100, pct ?? 0));
  const radius = 65;
  const circumference = 2 * Math.PI * radius;
  const dash = (circumference * clamped) / 100;
  const ticks = Array.from({ length: 60 }, (_, index) => {
    const angle = (index / 60) * Math.PI * 2 - Math.PI / 2;
    const inner = index % 5 === 0 ? 82 : 85;
    const outer = 89;
    const x1 = (90 + Math.cos(angle) * inner).toFixed(2);
    const y1 = (90 + Math.sin(angle) * inner).toFixed(2);
    const x2 = (90 + Math.cos(angle) * outer).toFixed(2);
    const y2 = (90 + Math.sin(angle) * outer).toFixed(2);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  const shown = pct == null ? '—' : formatPercent(pct);
  const aria = pct == null ? `${label}：未设置预算` : `${label}：${shown}`;
  return `
    <div class="dial${large ? ' dial--large' : ''}${tone === 'ok' ? '' : ` is-${tone}`}" role="img" aria-label="${escapeHtml(aria)}">
      <svg viewBox="0 0 180 180" aria-hidden="true">
        <circle cx="90" cy="90" r="78" fill="none" stroke="rgba(129,169,219,0.11)" stroke-width="1" vector-effect="non-scaling-stroke"/>
        <g class="dial-ticks" fill="none" stroke-width="1" vector-effect="non-scaling-stroke">${ticks}</g>
        <circle cx="90" cy="90" r="${radius}" fill="none" stroke="rgba(124,158,205,0.145)" stroke-width="11"/>
        <circle class="dial-progress" cx="90" cy="90" r="${radius}" fill="none" stroke-width="11" stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}" transform="rotate(-90 90 90)"/>
        <circle cx="90" cy="90" r="54" fill="none" stroke="rgba(129,169,219,0.09)" stroke-width="1" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="dial-center" aria-hidden="true">
        <span class="dial-label">${escapeHtml(label)}</span>
        <strong class="dial-value">${shown}</strong>
        <span class="dial-sub">${escapeHtml(sub)}</span>
      </div>
    </div>`;
}

/** Percent pill for metrics. `invert` means an increase is undesirable. */
function metricDeltaMarkup(value, invert = false) {
  if (value == null || !Number.isFinite(value)) return '<span class="metric-delta is-neutral">—</span>';
  if (Math.abs(value) < 0.05) return '<span class="metric-delta is-neutral">0.0%</span>';
  const up = value > 0;
  const bad = invert ? up : !up;
  return `<span class="metric-delta${bad ? ' is-bad' : ''}"><svg class="icon" aria-hidden="true"><use href="#ic-${up ? 'up' : 'down'}"></use></svg>${up ? '+' : '−'}${Math.abs(value).toFixed(1)}%</span>`;
}

function expenseDeltaMarkup(summary) {
  const delta = summary.expenseDeltaPct;
  if (delta == null) {
    return `<span class="delta-pill is-neutral">—</span><span class="delta-text">${summary.expenseCents === 0 && summary.prevExpenseCents === 0 ? '本月与上月均无支出' : '上月暂无支出，暂无可比数据'}</span>`;
  }
  if (Math.abs(delta) < 0.05) {
    return '<span class="delta-pill is-neutral"><svg class="icon" aria-hidden="true"><use href="#ic-minus"></use></svg>0.0%</span><span class="delta-text">与上月支出持平</span>';
  }
  const down = delta < 0;
  const diff = Math.abs(summary.expenseCents - summary.prevExpenseCents);
  const pillClass = down ? '' : ' is-bad';
  const sign = down ? '−' : '+';
  return `<span class="delta-pill${pillClass}"><svg class="icon" aria-hidden="true"><use href="#ic-${down ? 'down' : 'up'}"></use></svg>${sign}${Math.abs(delta).toFixed(1)}%</span><span class="delta-text">较上月${down ? '少' : '多'}支出 ${formatMoney(diff)}</span>`;
}

/* -------------------------------------------------------------------------- */
/* State + UI boot                                                            */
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
    } catch (error) {
      bootNotice = '本地账簿无法读取，原始内容已保留为恢复副本，并临时载入了演示账簿。';
      try {
        window.localStorage.setItem(`${STORAGE_KEY}:recovery:${Date.now()}`, stored);
      } catch {
        /* best effort only */
      }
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
  let saved = {};
  try {
    saved = JSON.parse(window.localStorage.getItem(UI_KEY) || '{}') || {};
  } catch {
    saved = {};
  }
  return {
    route: routeFromHash(),
    month: currentMonth(new Date()),
    filters: DEFAULT_FILTERS(),
    privacy: saved.privacy === true,
  };
}

function saveUi() {
  try {
    window.localStorage.setItem(UI_KEY, JSON.stringify({ privacy: ui.privacy }));
  } catch {
    /* UI preferences are non-critical */
  }
}

function buildNavigation() {
  els.primaryNav.innerHTML = NAV_ITEMS.map((item) => `
    <a class="nav-item" href="#/${item.route}" data-route="${item.route}">
      <span class="nav-num">${item.num}</span>
      <span class="nav-icon"><svg class="icon" aria-hidden="true"><use href="#ic-${item.icon}"></use></svg></span>
      <span class="nav-copy"><strong>${item.label}</strong><small>${item.en}</small></span>
      <span class="nav-arrow" aria-hidden="true"><svg class="icon"><use href="#ic-right"></use></svg></span>
    </a>`).join('');
  els.mobileNav.innerHTML = NAV_ITEMS.map((item) => `
    <a href="#/${item.route}" data-route="${item.route}">
      <svg class="icon" aria-hidden="true"><use href="#ic-${item.icon}"></use></svg>
      <span class="mnav-num" aria-hidden="true">${item.num}</span>
      <span>${item.label}</span>
    </a>`).join('');
}

function updateChrome() {
  const meta = ROUTE_META[ui.route];
  els.topbarCode.textContent = meta.code;
  els.topbarLabel.textContent = meta.label;
  document.title = `${meta.title} // 深蓝账簿`;
  els.monthMain.textContent = monthCode(ui.month);
  const [year, monthNumber] = ui.month.split('-');
  els.monthSub.textContent = `${MONTH_EN[Number(monthNumber) - 1]} · ${year}`;
  const thisMonth = currentMonth(new Date());
  els.nextMonth.disabled = ui.month >= thisMonth;
  els.prevMonth.disabled = ui.month <= '1900-01';
  els.monthReturn.hidden = ui.month === thisMonth;
  els.monthReturn.setAttribute('aria-label', '返回到本月');
  els.privacyToggle.setAttribute('aria-pressed', String(ui.privacy));
  els.privacyToggle.setAttribute('aria-label', ui.privacy ? '显示金额' : '隐藏金额');
  els.privacyToggle.title = ui.privacy ? '显示金额' : '隐藏金额';
  els.privacyUse.setAttribute('href', ui.privacy ? '#ic-eye-off' : '#ic-eye');
  document.documentElement.classList.toggle('privacy-on', ui.privacy);
  document.querySelectorAll('[data-route]').forEach((link) => {
    const active = link.dataset.route === ui.route;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function applyPrivacy(privacy) {
  ui.privacy = privacy;
  saveUi();
  updateChrome();
}

function renderPage() {
  const now = new Date();
  const renderers = { overview: renderOverview, ledger: renderLedger, budget: renderBudget, data: renderData };
  const renderer = renderers[ui.route] || renderOverview;
  trendChartModel = null;
  els.main.innerHTML = renderer(now);
  if (ui.route === 'overview') initTrendChart();
  updateLedgerResetButton();
  document.documentElement.dataset.route = ui.route;
}

/** Persist a complete next state, then re-render. Returns false when storage rejects the write. */
function commit(nextState, { message = '', kind = 'success' } = {}) {
  nextState.updatedAt = new Date().toISOString();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch (error) {
    showToast('保存失败：浏览器本地存储不可用或空间不足。请先导出备份，再检查浏览器设置。', 'error', { duration: 6500 });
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

/* -------------------------------------------------------------------------- */
/* Toast + confirmation                                                      */
/* -------------------------------------------------------------------------- */

function showToast(message, kind = 'info', { duration = 3800, undo = null } = {}) {
  if (!els.toastRegion) return null;
  while (els.toastRegion.children.length >= 3) els.toastRegion.firstElementChild.remove();
  const node = document.createElement('div');
  node.className = `toast is-${kind}`;
  const icon = kind === 'success' ? 'ic-check' : kind === 'error' ? 'ic-alert' : 'ic-spark';
  node.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#${icon}"></use></svg><div class="toast-message"></div>`;
  node.querySelector('.toast-message').textContent = message;
  let timer = null;
  const dismiss = () => {
    if (!node.isConnected) return;
    window.clearTimeout(timer);
    node.classList.add('is-leaving');
    window.setTimeout(() => node.remove(), 190);
  };
  if (undo && typeof undo.run === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = undo.label || '撤销';
    btn.addEventListener('click', () => {
      undo.run();
      dismiss();
    });
    node.appendChild(btn);
  }
  els.toastRegion.appendChild(node);
  if (duration > 0) timer = window.setTimeout(dismiss, undo ? Math.max(duration, 6500) : duration);
  return { dismiss };
}

function askConfirm({ title, message, confirmLabel = '确认', code = 'CONFIRM // ACTION', danger = true }) {
  if (els.confirmDialog.open) return Promise.resolve(false);
  els.confirmCode.textContent = code;
  els.confirmTitle.textContent = title;
  els.confirmMessage.textContent = message;
  els.confirmOk.textContent = confirmLabel;
  els.confirmOk.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
  els.confirmDialog.showModal();
  return new Promise((resolve) => {
    confirmResolver = resolve;
  });
}

/* -------------------------------------------------------------------------- */
/* Shared page chrome                                                         */
/* -------------------------------------------------------------------------- */

function cycleAside() {
  return `
    <aside class="heading-aside" aria-label="当前周期信息">
      <div class="heading-meta"><span>当前周期 CYCLE</span><strong>${formatMonthRange(ui.month)}</strong></div>
      <div class="heading-meta"><span>本地记录 STORAGE</span><strong>${state.transactions.length} RECORDS</strong></div>
    </aside>`;
}

function pageHeading({ kicker, title, en, sub, aside = cycleAside() }) {
  return `
    <header class="page-heading">
      <div class="heading-copy">
        <p class="eyebrow">${kicker}</p>
        <h1 class="page-title">${title}<span class="title-slash" aria-hidden="true">/</span><span class="title-en">${en}</span></h1>
        <p class="page-sub">${sub}</p>
      </div>
      ${aside}
    </header>`;
}

function demoBanner() {
  if (!state.isDemo) return '';
  return `
    <div class="demo-banner" role="status">
      <span class="demo-ribbon"><svg class="icon" aria-hidden="true"><use href="#ic-spark"></use></svg>DEMO FEED</span>
      <p><strong>演示账簿</strong><span>当前是用于展示的样例数据。开始正式记账前，请先清空演示内容。</span></p>
      <button type="button" class="text-link" data-action="clear-demo">清空演示并开始记账<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button>
    </div>`;
}

function pageFooter() {
  return `
    <footer class="page-footer">
      <span>DEEPBLUE LEDGER // LOCAL FINANCIAL TERMINAL</span>
      <span>ALL RECORDS STAY ON THIS DEVICE</span>
    </footer>`;
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

function trendPanelMarkup(month, summary, now) {
  const hasChart = summary.expenseCents > 0 && summary.elapsedDays > 0;
  let content = '';
  if (!hasChart) {
    const future = summary.elapsedDays === 0;
    content = `
      <div class="trend-empty">
        <svg class="icon" aria-hidden="true"><use href="#ic-${future ? 'calendar' : 'spark'}"></use></svg>
        <span>${future ? '这个周期还没有开始。' : '本月还没有支出流水。'}</span>
        ${future ? '' : '<button type="button" class="text-link" data-action="add-transaction">记录第一笔支出<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button>'}
      </div>`;
  } else {
    const chart = buildTrendChartModel(month, summary, now);
    const benchNow = Math.round((summary.budgetCents * summary.elapsedDays) / summary.daysInMonth);
    const paceDiff = summary.budgetCents > 0 ? summary.expenseCents - benchNow : null;
    let pace = '<span class="trend-pace is-neutral">尚未设置预算基准</span>';
    if (paceDiff != null) {
      if (paceDiff > 50) pace = `<span class="trend-pace"><svg class="icon" aria-hidden="true"><use href="#ic-up"></use></svg>较预算基准超前 ${formatMoney(paceDiff)}</span>`;
      else if (paceDiff < -50) pace = `<span class="trend-pace is-good"><svg class="icon" aria-hidden="true"><use href="#ic-down"></use></svg>较预算基准结余 ${formatMoney(-paceDiff)}</span>`;
      else pace = '<span class="trend-pace is-good">与预算基准基本同步</span>';
    }
    content = `
      <div class="trend-summary">
        <strong class="sensitive">${formatMoney(summary.expenseCents)}</strong>
        <span>截至第 ${summary.elapsedDays} 天累计</span>
        ${pace}
      </div>
      ${chart.html}
      <div class="trend-foot">
        <span>区间 <span class="mono">${month}.01 — ${pad2(summary.daysInMonth)}</span></span>
        <span>已过 ${summary.elapsedDays} / ${summary.daysInMonth} 天 · 时间进度 ${formatPercent(summary.timePct)}</span>
      </div>`;
  }
  return `
    <section class="panel panel-trend" aria-labelledby="trend-title">
      <header class="panel-head">
        <div>
          <p class="panel-kicker">FLOW TRACE // 支出趋势</p>
          <h2 class="panel-title" id="trend-title">累计支出轨迹</h2>
        </div>
        ${hasChart ? `
          <div class="trend-head-right">
            <div class="chart-legend" aria-label="图例">
              <span class="legend-item">累计支出</span>
              ${summary.budgetCents > 0 ? '<span class="legend-item legend-item--ideal">预算基准</span>' : ''}
            </div>
          </div>` : ''}
      </header>
      ${content}
    </section>`;
}

function buildTrendChartModel(month, summary, now) {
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
  const H = compact ? 236 : 262;
  const pad = compact ? { left: 34, right: 9, top: 12, bottom: 24 } : { left: 49, right: 14, top: 12, bottom: 26 };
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

  const isThisMonth = month === currentMonth(now);
  const showToday = isThisMonth && actualLast < days;
  const todayAnchor = actualLast > days * 0.8 ? 'end' : 'start';
  const todayLabel = showToday ? `<line class="svg-today-line" x1="${f(x(actualLast))}" x2="${f(x(actualLast))}" y1="${pad.top}" y2="${f(y(0))}"/>
    <text class="svg-today-text" x="${f(x(actualLast) + (todayAnchor === 'end' ? -5 : 5))}" y="${pad.top + 11}" text-anchor="${todayAnchor}">D${pad2(actualLast)}</text>` : '';

  const lastValue = actual[actualLast - 1];
  const html = `
    <div class="trend-chart" id="trend-chart">
      <svg id="trend-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="累计支出趋势图">
        <defs>
          <linearGradient id="trend-area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#4fe6ff" stop-opacity="0.25"/>
            <stop offset="72%" stop-color="#4fe6ff" stop-opacity="0.045"/>
            <stop offset="100%" stop-color="#4fe6ff" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${grid}
        ${xLabels}
        ${todayLabel}
        <path class="svg-actual-area" d="${areaPath}"/>
        ${idealPath ? `<path class="svg-ideal-line" d="${idealPath}"/>` : ''}
        <path class="svg-actual-line" d="${linePath}"/>
        <circle class="svg-end-halo" cx="${f(x(actualLast))}" cy="${f(y(lastValue))}" r="8" vector-effect="non-scaling-stroke"/>
        <circle class="svg-end-dot" cx="${f(x(actualLast))}" cy="${f(y(lastValue))}" r="3.8" vector-effect="non-scaling-stroke"/>
        <line class="svg-hover-line" id="trend-hover-line" x1="0" x2="0" y1="${pad.top}" y2="${f(y(0))}" visibility="hidden"/>
        <circle class="svg-hover-dot" id="trend-hover-dot" cx="0" cy="0" r="4.6" visibility="hidden" vector-effect="non-scaling-stroke"/>
        <rect class="trend-hit" x="${pad.left}" y="${pad.top}" width="${f(plotW)}" height="${f(plotH)}" tabindex="0" role="slider" aria-label="逐日累计支出" aria-valuemin="1" aria-valuemax="${actualLast}" aria-valuenow="${actualLast}" aria-valuetext="第 ${actualLast} 天，累计支出 ${formatMoney(lastValue)}"/>
      </svg>
      <div class="chart-tooltip sensitive" id="trend-tooltip" hidden></div>
    </div>`;

  trendChartModel = { month, W, H, days, pad, plotW, plotH, actualLast, actual, budgetCents: summary.budgetCents, x, y };
  return { html };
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

function initTrendChart() {
  const model = trendChartModel;
  if (!model) return;
  const svg = document.getElementById('trend-svg');
  const hit = svg?.querySelector('.trend-hit');
  const tooltip = document.getElementById('trend-tooltip');
  const hoverLine = document.getElementById('trend-hover-line');
  const hoverDot = document.getElementById('trend-hover-dot');
  if (!svg || !hit || !tooltip || !hoverLine || !hoverDot) return;
  const container = document.getElementById('trend-chart');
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
      <strong>${model.month}.${pad2(activeDay)} // D${pad2(activeDay)}</strong>
      <div class="tt-row"><span>累计支出</span><b>${formatMoney(value)}</b></div>
      ${benchmark != null ? `<div class="tt-row is-benchmark"><span>预算基准</span><b>${formatMoney(benchmark)}</b></div>` : ''}`;
    tooltip.hidden = false;
    const svgRect = svg.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const leftInContainer = svgRect.left - containerRect.left + (cx / model.W) * svgRect.width;
    const topInContainer = svgRect.top - containerRect.top + (cy / model.H) * svgRect.height;
    tooltip.style.left = `${Math.max(78, Math.min(svgRect.width - 78, leftInContainer))}px`;
    tooltip.style.top = `${Math.max(34, topInContainer)}px`;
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

function donutPanelMarkup(month, summary) {
  const breakdown = categoryBreakdown(state, month);
  if (breakdown.length === 0) {
    return `
      <section class="panel panel-donut" aria-labelledby="donut-title">
        <header class="panel-head">
          <div>
            <p class="panel-kicker">ALLOCATION MAP // 分类构成</p>
            <h2 class="panel-title" id="donut-title">支出去了哪里</h2>
          </div>
        </header>
        <div class="donut-empty">
          <svg class="icon" aria-hidden="true"><use href="#ic-budget"></use></svg>
          <span>本月还没有支出记录。<br>记账后，这里会生成分类占比图。</span>
        </div>
      </section>`;
  }

  const slices = collapseBreakdown(breakdown, 4);
  const C = 100;
  let offset = 0;
  const circles = slices.map((slice) => {
    const len = Math.max(slice.pct * (C / 100) - 0.85, 0.25);
    const circle = `<circle cx="90" cy="90" r="63" fill="none" stroke="${slice.color || '#617795'}" stroke-width="15" pathLength="100" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 90 90)"/>`;
    offset += slice.pct;
    return circle;
  }).join('');
  const legend = slices.map((slice) => `
    <li style="--cat:${slice.color || '#617795'}">
      <i class="legend-dot" aria-hidden="true"></i>
      <span class="legend-name">${slice.isRest ? `其余 ${slice.count} 类` : slice.label}<em>${slice.en}</em></span>
      <span class="legend-figures"><span class="sensitive">${formatMoney(slice.cents)}</span><small>${formatPercent(slice.pct)}</small></span>
    </li>`).join('');

  return `
    <section class="panel panel-donut" aria-labelledby="donut-title">
      <header class="panel-head">
        <div>
          <p class="panel-kicker">ALLOCATION MAP // 分类构成</p>
          <h2 class="panel-title" id="donut-title">支出去了哪里</h2>
        </div>
        <span class="panel-link" aria-hidden="true">${breakdown.length} 类</span>
      </header>
      <div class="donut-body">
        <div class="donut-visual">
          <svg viewBox="0 0 180 180" role="img" aria-label="本月支出分类占比图">
            <circle cx="90" cy="90" r="77" fill="none" stroke="rgba(125,165,214,0.16)" stroke-width="1.2" stroke-dasharray="1.2 4.6" transform="rotate(-90 90 90)"/>
            <circle cx="90" cy="90" r="63" fill="none" stroke="rgba(124,158,205,0.14)" stroke-width="15"/>
            ${circles}
          </svg>
          <div class="donut-center" aria-hidden="true">
            <span>本月总支出</span>
            <strong class="sensitive">${formatMoneyCompact(summary.expenseCents)}</strong>
            <small>OUTFLOW</small>
          </div>
        </div>
        <ul class="donut-legend" aria-label="支出类别排行">${legend}</ul>
      </div>
      <div class="donut-foot">
        <span>最大支出 <strong>${breakdown[0].label} ${formatPercent(breakdown[0].pct)}</strong></span>
        <span class="mono">${breakdown.length} CATEGORIES</span>
      </div>
    </section>`;
}

function renderOverview(now) {
  const summary = summarizeMonth(state, ui.month, now);
  const signal = signalFor(summary);
  const tone = toneClass(signal.tone);
  const usageText = summary.usagePct == null ? '—' : formatPercent(summary.usagePct);
  const budgetConfigured = summary.budgetCents > 0;
  const hero = moneyParts(summary.expenseCents);
  const budgetTotal = moneyParts(summary.budgetCents);

  const configured = summary.statuses.filter((status) => status.budgetCents > 0);
  const rank = { over: 0, warn: 1, ok: 2 };
  const rankedBrief = [...configured].sort((a, b) => (rank[a.status] - rank[b.status]) || ((b.pct ?? 0) - (a.pct ?? 0))).slice(0, 4);

  let briefBody = '';
  if (configured.length === 0) {
    briefBody = `
      <div class="empty-state empty-compact">
        <svg class="icon" aria-hidden="true"><use href="#ic-budget"></use></svg>
        <h3>尚未设置预算额度</h3>
        <p>为每个分类分配月度额度，看板才会计算使用率并触发预警。</p>
        <button type="button" class="btn btn-secondary" data-action="edit-budgets">设置预算</button>
      </div>`;
  } else {
    briefBody = `<div class="brief-list">${rankedBrief.map((status) => `
      <div class="brief-row status-${status.status}">
        ${categoryBadge(status)}
        <div class="brief-main">
          <div class="brief-title">
            <strong>${status.label}</strong><small>${status.code}</small>
            <span class="status-pill status-${status.status}">${statusLabel(status.status, status.pct)}</span>
          </div>
          <div class="brief-bar" role="img" aria-label="${status.label}预算已用 ${formatPercent(status.pct)}"><span style="--bar:${Math.min(100, status.pct ?? 0).toFixed(1)}%"></span></div>
        </div>
        <div class="brief-amount">
          <strong class="sensitive">${formatMoney(status.spentCents)}</strong>
          <span>OF <em>${formatMoney(status.budgetCents)}</em></span>
        </div>
      </div>`).join('')}</div>
      <div class="brief-more">
        <span>已配置 <strong>${configured.length}</strong> 项分类额度</span>
        <span>${summary.warningCount > 0 ? `<strong>${summary.warningCount}</strong> 项需关注` : '全部运行正常'}</span>
      </div>`;
  }

  const recent = sortByNewest(transactionsInMonth(state, ui.month)).slice(0, 5);
  const recentBody = recent.length === 0
    ? `<div class="empty-state empty-compact">
        <svg class="icon" aria-hidden="true"><use href="#ic-ledger"></use></svg>
        <h3>本月还没有流水</h3>
        <p>从记录第一笔开始，让数字勾勒你的资金轨迹。</p>
        <button type="button" class="btn btn-secondary" data-action="add-transaction">记一笔</button>
      </div>`
    : `<ul class="recent-list">${recent.map((tx) => {
        const category = getCategory(tx.type, tx.category);
        const income = tx.type === 'income';
        return `<li>
          <div class="recent-row">
            ${categoryBadge(category, true)}
            <div class="recent-copy">
              <strong>${escapeHtml(tx.note || category.label)}</strong>
              <span>${category.label} · ${shortDate(tx.date)} · ${paymentLabel(tx.payment)}</span>
            </div>
            <span class="recent-amount${income ? ' is-income' : ''} sensitive">${income ? '+' : '−'}${formatMoney(tx.amountCents)}</span>
          </div>
        </li>`;
      }).join('')}</ul>`;

  const heroMeter = budgetConfigured
    ? `<div class="meter-foot">
        <span>已用 <b class="sensitive">${formatMoney(summary.expenseCents)}</b></span>
        <span>额度 <b class="sensitive">${formatMoney(summary.budgetCents)}</b></span>
        <span class="remaining">剩余 <b class="sensitive">${summary.remainingCents >= 0 ? formatMoney(summary.remainingCents) : `−${formatMoney(-summary.remainingCents)}`}</b></span>
      </div>`
    : `<div class="meter-foot">
        <span>已用 <b class="sensitive">${formatMoney(summary.expenseCents)}</b></span>
        <span>额度 <b>未设置</b></span>
        <span class="remaining"><button type="button" class="text-link" data-action="edit-budgets">设置月度预算<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></button></span>
      </div>`;

  return `
    <div class="page page--overview">
      ${pageHeading({
        kicker: 'CONTROL DECK // 01',
        title: '终端总览', en: 'OVERVIEW',
        sub: '汇总本月资金流向、预算执行与重点分类。所有数字都在你的设备上实时计算。',
      })}
      ${demoBanner()}
      <div class="overview-top">
        <section class="hero panel${tone}" aria-labelledby="hero-title">
          <header class="hero-head">
            <div class="hero-heading">
              <p class="panel-kicker">MONTHLY OUTFLOW // 本月支出</p>
              <h2 class="hero-title" id="hero-title">月度支出态势</h2>
            </div>
            <span class="signal-tag${tone}">${signal.label}</span>
          </header>
          <div class="hero-main">
            <div class="hero-amount-block">
              <p class="hero-amount sensitive" role="img" aria-label="本月支出 ${formatMoney(summary.expenseCents)}">
                <span class="hero-currency" aria-hidden="true">¥</span><span class="hero-int" aria-hidden="true">${hero.whole}</span><span class="hero-dec" aria-hidden="true">.${hero.fraction}</span>
              </p>
              <div class="hero-delta">${expenseDeltaMarkup(summary)}</div>
            </div>
            ${dialMarkup(summary.usagePct, { label: '预算使用率', sub: budgetConfigured ? 'UTILIZATION' : 'NO BUDGET' })}
          </div>
          <div class="hero-meter">
            <div class="meter-head">
              <span>预算使用率 <small>UTILIZATION</small></span>
              <strong>${usageText}</strong>
            </div>
            <div class="meter-track" role="img" aria-label="预算使用率 ${usageText}；时间进度 ${formatPercent(summary.timePct)}">
              <span class="meter-fill" style="--usage:${Math.max(0, Math.min(100, summary.usagePct ?? 0)).toFixed(1)}%"></span>
              <span class="meter-timepin" style="--time:${Math.max(0, Math.min(100, summary.timePct)).toFixed(1)}%" title="时间进度 ${formatPercent(summary.timePct)}"></span>
            </div>
            ${heroMeter}
          </div>
        </section>

        <aside class="metric-stack" aria-label="本月关键指标">
          <article class="metric-card metric-card--income panel">
            <div class="metric-top">
              <span class="metric-label">本月收入 <small>INFLOW</small></span>
              <span class="metric-icon" aria-hidden="true"><svg class="icon"><use href="#ic-up"></use></svg></span>
            </div>
            <div class="metric-value sensitive">${formatMoney(summary.incomeCents)}</div>
            <div class="metric-foot">
              ${metricDeltaMarkup(summary.incomeDeltaPct)}
              <span>较上月</span>
              <span class="metric-code">IN-02</span>
            </div>
          </article>
          <article class="metric-card metric-card--net panel">
            <div class="metric-top">
              <span class="metric-label">可用结余 <small>NET BALANCE</small></span>
              <span class="metric-icon" aria-hidden="true"><svg class="icon"><use href="#ic-spark"></use></svg></span>
            </div>
            <div class="metric-value sensitive">${summary.netCents < 0 ? '−' : ''}${formatMoney(Math.abs(summary.netCents))}</div>
            <div class="metric-foot">
              ${metricDeltaMarkup(summary.netDeltaPct)}
              <span>储蓄率 ${formatPercent(summary.savingsRatePct)}</span>
              <span class="metric-code">BAL-03</span>
            </div>
          </article>
          <article class="metric-card metric-card--daily panel">
            <div class="metric-top">
              <span class="metric-label">日均支出 <small>DAILY AVG</small></span>
              <span class="metric-icon" aria-hidden="true"><svg class="icon"><use href="#ic-calendar"></use></svg></span>
            </div>
            <div class="metric-value sensitive">${summary.averageDailyCents == null ? '—' : formatMoney(summary.averageDailyCents)}</div>
            <div class="metric-foot">
              <span>${summary.elapsedDays > 0 ? `按已过 ${summary.elapsedDays} / ${summary.daysInMonth} 天估算` : '该周期尚未开始'}</span>
              <span class="metric-code">AVG-04</span>
            </div>
          </article>
        </aside>
      </div>

      <div class="overview-row overview-row--charts">
        ${trendPanelMarkup(ui.month, summary, now)}
        ${donutPanelMarkup(ui.month, summary)}
      </div>

      <div class="overview-row overview-row--lower">
        <section class="panel panel-budget-brief" aria-labelledby="brief-title">
          <header class="panel-head">
            <div>
              <p class="panel-kicker">BUDGET SIGNAL // 预算态势</p>
              <h2 class="panel-title" id="brief-title">需要关注的分类</h2>
            </div>
            <a class="panel-link" href="#/budget">全部预算<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></a>
          </header>
          ${briefBody}
        </section>

        <section class="panel panel-recent" aria-labelledby="recent-title">
          <header class="panel-head">
            <div>
              <p class="panel-kicker">RECENT FEED // 最近流水</p>
              <h2 class="panel-title" id="recent-title">最新记录</h2>
            </div>
            <a class="panel-link" href="#/ledger">查看全部<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></a>
          </header>
          ${recentBody}
        </section>
      </div>
      ${pageFooter()}
    </div>`;
}

/* -------------------------------------------------------------------------- */
/* Ledger                                                                    */
/* -------------------------------------------------------------------------- */

function filtersAreActive() {
  const f = ui.filters;
  return f.query.trim() !== '' || f.type !== 'all' || f.category !== 'all' || f.sort !== 'date_desc';
}

function updateLedgerResetButton() {
  const button = document.getElementById('ledger-reset');
  if (!button) return;
  button.disabled = !filtersAreActive() || transactionsInMonth(state, ui.month).length === 0;
}

function filteredTransactions() {
  const f = ui.filters;
  const query = f.query.trim().toLowerCase();
  let list = transactionsInMonth(state, ui.month);
  if (f.type !== 'all') list = list.filter((tx) => tx.type === f.type);
  if (f.category !== 'all') list = list.filter((tx) => tx.category === f.category);
  if (query) {
    list = list.filter((tx) => {
      const category = getCategory(tx.type, tx.category);
      const haystack = `${tx.note} ${category?.label || ''} ${category?.en || ''} ${paymentLabel(tx.payment)} ${tx.type === 'income' ? '收入' : '支出'}`.toLowerCase();
      return query.split(/\s+/).every((term) => haystack.includes(term));
    });
  }
  const sorted = [...list];
  switch (f.sort) {
    case 'date_asc':
      sorted.sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
      break;
    case 'amount_desc':
      sorted.sort((a, b) => b.amountCents - a.amountCents || b.date.localeCompare(a.date));
      break;
    case 'amount_asc':
      sorted.sort((a, b) => a.amountCents - b.amountCents || b.date.localeCompare(a.date));
      break;
    default:
      return sortByNewest(sorted);
  }
  return sorted;
}

function ledgerResultsMarkup() {
  const filtered = filteredTransactions();
  const totalExpense = filtered.filter((tx) => tx.type === 'expense').reduce((sum, tx) => sum + tx.amountCents, 0);
  const totalIncome = filtered.filter((tx) => tx.type === 'income').reduce((sum, tx) => sum + tx.amountCents, 0);
  const monthHasData = transactionsInMonth(state, ui.month).length > 0;

  const resultBar = `
    <div class="ledger-result-bar">
      <span class="result-count" role="status"><strong>${filtered.length}</strong>条结果</span>
      <div class="result-totals">
        <span class="is-expense">支出 <b class="sensitive">${formatMoney(totalExpense)}</b></span>
        <span class="is-income">收入 <b class="sensitive">${formatMoney(totalIncome)}</b></span>
        <span>净额 <b class="sensitive">${formatMoney(totalIncome - totalExpense, { signed: true })}</b></span>
      </div>
    </div>`;

  if (filtered.length === 0) {
    const empty = monthHasData
      ? `<div class="ledger-empty-wrap"><div class="empty-state">
          <svg class="icon" aria-hidden="true"><use href="#ic-search"></use></svg>
          <h3>没有符合条件的流水</h3>
          <p>当前筛选组合没有匹配项。试试更换关键词，或者清除全部筛选。</p>
          <button type="button" class="btn btn-secondary" data-action="reset-filters">清除筛选</button>
        </div></div>`
      : `<div class="ledger-empty-wrap"><div class="empty-state">
          <svg class="icon" aria-hidden="true"><use href="#ic-ledger"></use></svg>
          <h3>这个月还没有流水</h3>
          <p>记下第一笔收入或支出，账本会从这里开始记录。</p>
          <button type="button" class="btn btn-secondary" data-action="add-transaction">记一笔</button>
        </div></div>`;
    return resultBar + empty;
  }

  const display = filtered.slice(0, MAX_RENDERED_ROWS);
  const groups = new Map();
  for (const tx of display) {
    if (!groups.has(tx.date)) groups.set(tx.date, []);
    groups.get(tx.date).push(tx);
  }

  const groupHtml = [...groups.entries()].map(([date, items]) => {
    const dayExpense = items.filter((tx) => tx.type === 'expense').reduce((sum, tx) => sum + tx.amountCents, 0);
    const dayIncome = items.filter((tx) => tx.type === 'income').reduce((sum, tx) => sum + tx.amountCents, 0);
    const rows = items.map((tx) => {
      const category = getCategory(tx.type, tx.category);
      const income = tx.type === 'income';
      const title = tx.note || category.label;
      return `<li>
        <div class="tx-row">
          ${categoryBadge(category, true)}
          <div class="tx-main">
            <span class="tx-note">${escapeHtml(title)}</span>
            <span class="tx-meta">${category.label} · ${paymentLabel(tx.payment)} · ${income ? '收入' : '支出'}</span>
          </div>
          <span class="tx-amount sensitive${income ? ' is-income' : ''}">${income ? '+' : '−'}${formatMoney(tx.amountCents)}</span>
          <div class="tx-actions">
            <button type="button" class="row-action" data-action="edit-tx" data-id="${escapeHtml(tx.id)}" aria-label="编辑流水：${escapeHtml(title)}" title="编辑"><svg class="icon" aria-hidden="true"><use href="#ic-edit"></use></svg></button>
            <button type="button" class="row-action is-danger" data-action="delete-tx" data-id="${escapeHtml(tx.id)}" aria-label="删除流水：${escapeHtml(title)}" title="删除"><svg class="icon" aria-hidden="true"><use href="#ic-trash"></use></svg></button>
          </div>
        </div>
      </li>`;
    }).join('');
    return `<section class="ledger-group" aria-label="${date} 的流水">
      <div class="tx-day-head">
        <div class="day-left"><span class="day-date">${shortDate(date).replace('/', '.')}</span><span class="day-week">${weekdayCN(date)} · ${date.slice(0, 7).replace('-', '.')}</span></div>
        <div class="day-sums">
          ${dayExpense > 0 ? `<span>支出 <span class="sensitive">${formatMoney(dayExpense)}</span></span>` : ''}
          ${dayIncome > 0 ? `<span class="is-income">收入 <span class="sensitive">+${formatMoney(dayIncome)}</span></span>` : ''}
        </div>
      </div>
      <ul class="tx-list">${rows}</ul>
    </section>`;
  }).join('');

  const more = filtered.length > display.length
    ? `<p class="ledger-more">仅展示前 ${display.length} 条结果，请缩小筛选范围以查看其余 ${filtered.length - display.length} 条记录。</p>`
    : '';
  return resultBar + groupHtml + more;
}

function ledgerCategoryOptions() {
  const selected = ui.filters.category;
  const expenseOptions = EXPENSE_CATEGORIES.map((category) => `<option value="${category.id}"${selected === category.id ? ' selected' : ''}>${category.label}</option>`).join('');
  const incomeOptions = INCOME_CATEGORIES.map((category) => `<option value="${category.id}"${selected === category.id ? ' selected' : ''}>${category.label}</option>`).join('');
  return `<option value="all"${selected === 'all' ? ' selected' : ''}>全部分类</option><optgroup label="支出分类">${expenseOptions}</optgroup><optgroup label="收入分类">${incomeOptions}</optgroup>`;
}

function sortOptionsMarkup() {
  const options = [['date_desc', '最新优先'], ['date_asc', '最早优先'], ['amount_desc', '金额从高到低'], ['amount_asc', '金额从低到高']];
  return options.map(([value, label]) => `<option value="${value}"${ui.filters.sort === value ? ' selected' : ''}>${label}</option>`).join('');
}

function renderLedger() {
  const monthTx = transactionsInMonth(state, ui.month);
  const countAll = monthTx.length;
  const countExpense = monthTx.filter((tx) => tx.type === 'expense').length;
  const countIncome = monthTx.filter((tx) => tx.type === 'income').length;
  const activeType = ui.filters.type;
  return `
    <div class="page page--ledger">
      ${pageHeading({
        kicker: 'ARCHIVE DECK // 02',
        title: '流水档案', en: 'LEDGER',
        sub: '检索、编辑与回看每一笔记录。筛选只影响当前显示，不会改动你的数据。',
      })}
      ${demoBanner()}
      <section class="panel ledger-panel" aria-label="流水列表与筛选">
        <div class="ledger-toolbar">
          <div class="type-tabs" role="group" aria-label="按收支类型筛选">
            <button type="button" class="type-tab${activeType === 'all' ? ' is-active' : ''}" data-action="set-type" data-type="all" aria-pressed="${activeType === 'all'}">全部<span class="count">${countAll}</span></button>
            <button type="button" class="type-tab${activeType === 'expense' ? ' is-active' : ''}" data-action="set-type" data-type="expense" aria-pressed="${activeType === 'expense'}">支出<span class="count">${countExpense}</span></button>
            <button type="button" class="type-tab${activeType === 'income' ? ' is-active' : ''}" data-action="set-type" data-type="income" aria-pressed="${activeType === 'income'}">收入<span class="count">${countIncome}</span></button>
          </div>
          <div class="ledger-tools">
            <label class="search-box">
              <span class="sr-only">搜索流水</span>
              <svg class="icon" aria-hidden="true"><use href="#ic-search"></use></svg>
              <input type="search" id="ledger-search" placeholder="搜索备注、分类或方式…" value="${escapeHtml(ui.filters.query)}" autocomplete="off" spellcheck="false" maxlength="60">
            </label>
            <label>
              <span class="sr-only">按分类筛选</span>
              <select id="ledger-category" aria-label="按分类筛选">${ledgerCategoryOptions()}</select>
            </label>
            <label>
              <span class="sr-only">排序方式</span>
              <select id="ledger-sort" aria-label="排序方式">${sortOptionsMarkup()}</select>
            </label>
            <button type="button" class="icon-btn" id="ledger-reset" data-action="reset-filters" aria-label="清除全部筛选" title="清除筛选"><svg class="icon" aria-hidden="true"><use href="#ic-reset"></use></svg></button>
          </div>
        </div>
        <div id="ledger-results">${ledgerResultsMarkup()}</div>
      </section>
      ${pageFooter()}
    </div>`;
}

function syncLedgerFilterControls() {
  if (ui.route !== 'ledger') return;
  document.querySelectorAll('[data-action="set-type"]').forEach((button) => {
    const active = button.dataset.type === ui.filters.type;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const category = document.getElementById('ledger-category');
  const sort = document.getElementById('ledger-sort');
  const search = document.getElementById('ledger-search');
  if (category) category.value = ui.filters.category;
  if (sort) sort.value = ui.filters.sort;
  if (search && search.value !== ui.filters.query) search.value = ui.filters.query;
  const results = document.getElementById('ledger-results');
  if (results) results.innerHTML = ledgerResultsMarkup();
  updateLedgerResetButton();
}

function setLedgerType(type) {
  if (!['all', 'expense', 'income'].includes(type)) return;
  ui.filters.type = type;
  if (ui.filters.category !== 'all') {
    const category = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].find((item) => item.id === ui.filters.category);
    if (!category) ui.filters.category = 'all';
    else if (type !== 'all') {
      const belongs = (type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).some((item) => item.id === ui.filters.category);
      if (!belongs) ui.filters.category = 'all';
    }
  }
  syncLedgerFilterControls();
}

function resetLedgerFilters() {
  ui.filters = DEFAULT_FILTERS();
  syncLedgerFilterControls();
  document.getElementById('ledger-search')?.focus();
}

/* -------------------------------------------------------------------------- */
/* Budget                                                                     */
/* -------------------------------------------------------------------------- */

function budgetCallout(summary) {
  if (summary.budgetCents <= 0) {
    return `<p class="budget-callout is-neutral"><svg class="icon" aria-hidden="true"><use href="#ic-info"></use></svg><span>还没有设置预算额度。为分类分配月度预算后，这里会显示使用率、余额与节奏提醒。</span></p>`;
  }
  if (summary.elapsedDays === 0) {
    return `<p class="budget-callout is-neutral"><svg class="icon" aria-hidden="true"><use href="#ic-calendar"></use></svg><span>这个周期尚未开始，预算使用率会在第一笔支出出现后更新。</span></p>`;
  }
  const usage = summary.usagePct;
  const lead = usage - summary.timePct;
  if (usage > 100) {
    return `<p class="budget-callout is-over"><svg class="icon" aria-hidden="true"><use href="#ic-alert"></use></svg><span>本月支出已超出预算 <strong>${formatMoney(-summary.remainingCents)}</strong>。建议检查高支出分类，调整后续消费计划。</span></p>`;
  }
  if (usage >= 80) {
    return `<p class="budget-callout"><svg class="icon" aria-hidden="true"><use href="#ic-alert"></use></svg><span>预算使用率已达 <strong>${formatPercent(usage)}</strong>，剩余可用 <strong>${formatMoney(summary.remainingCents)}</strong>。请留意接下来的支出。</span></p>`;
  }
  if (lead > 8) {
    return `<p class="budget-callout"><svg class="icon" aria-hidden="true"><use href="#ic-alert"></use></svg><span>支出进度领先时间进度 <strong>${lead.toFixed(1)} 个百分点</strong>。目前仍在额度内，但节奏偏快，请留意后续支出。</span></p>`;
  }
  if (lead < -8) {
    return `<p class="budget-callout is-good"><svg class="icon" aria-hidden="true"><use href="#ic-check"></use></svg><span>支出进度低于时间进度 <strong>${Math.abs(lead).toFixed(1)} 个百分点</strong>，当前预算节奏从容。</span></p>`;
  }
  return `<p class="budget-callout is-good"><svg class="icon" aria-hidden="true"><use href="#ic-check"></use></svg><span>支出进度与时间进度基本同步，预算运行平稳。</span></p>`;
}

function renderBudget(now) {
  const summary = summarizeMonth(state, ui.month, now);
  const signal = signalFor(summary);
  const tone = toneClass(signal.tone);
  const budgetConfigured = summary.budgetCents > 0;
  const totalParts = moneyParts(summary.budgetCents);
  const usageText = summary.usagePct == null ? '—' : formatPercent(summary.usagePct);
  const attention = summary.statuses.filter((status) => status.status === 'warn' || status.status === 'over');
  const spendPct = Math.max(0, Math.min(100, summary.usagePct ?? 0));

  const cards = summary.statuses.map((status) => {
    const remainingLabel = status.status === 'unset'
      ? '未设上限'
      : status.status === 'over'
        ? `超出 ${formatMoney(-status.remainingCents)}`
        : status.status === 'warn' && (status.pct ?? 0) >= 100
          ? '额度已用尽'
          : `剩余 ${formatMoney(status.remainingCents)}`;
    return `
      <article class="budget-card panel status-${status.status}" aria-label="${status.label}预算：${statusLabel(status.status, status.pct)}">
        <header class="budget-card-top">
          <div class="budget-card-title">
            ${categoryBadge(status)}
            <div><h3>${status.label}</h3><small>${status.code} // ${status.en}</small></div>
          </div>
          <button type="button" class="icon-btn" data-action="edit-budgets" data-focus="${status.id}" aria-label="编辑${status.label}预算" title="编辑${status.label}预算"><svg class="icon" aria-hidden="true"><use href="#ic-edit"></use></svg></button>
        </header>
        <div class="budget-card-nums">
          <div class="budget-num"><span>已用 <small>SPENT</small></span><strong class="sensitive">${formatMoney(status.spentCents)}</strong></div>
          <div class="budget-num budget-num--limit"><span>额度 <small>LIMIT</small></span><strong class="sensitive">${status.budgetCents > 0 ? formatMoney(status.budgetCents) : '未设置'}</strong></div>
        </div>
        <div class="budget-card-bar" role="img" aria-label="${status.label}预算使用率 ${status.pct == null ? '未设置' : formatPercent(status.pct)}"><span style="--bar:${Math.min(100, status.pct ?? 0).toFixed(1)}%"></span></div>
        <footer class="budget-card-foot">
          <span class="status-pill status-${status.status}">${statusLabel(status.status, status.pct)}</span>
          <span class="card-remain">${remainingLabel}</span>
          <span class="card-pct">${status.pct == null ? '—' : formatPercent(status.pct)}</span>
        </footer>
      </article>`;
  }).join('');

  const alertMarkup = attention.length > 0
    ? `<div class="budget-alert" role="status">
        <svg class="icon" aria-hidden="true"><use href="#ic-alert"></use></svg>
        <strong>${attention.length} 项分类预算需要关注</strong>
        <span class="alert-chips">${attention.map((status) => `<span class="alert-chip${status.status === 'over' ? ' is-over' : ''}"><i aria-hidden="true"></i>${status.label} ${formatPercent(status.pct)}</span>`).join('')}</span>
      </div>`
    : '';

  return `
    <div class="page page--budget">
      ${pageHeading({
        kicker: 'ALLOCATION DECK // 03',
        title: '预算控制', en: 'BUDGET',
        sub: '给每个支出分类划定边界。预算按月循环，使用率达到 80% 预警、超过 100% 标记超支。',
      })}
      ${demoBanner()}
      <section class="budget-command panel${tone}" aria-label="本月预算总览">
        <div class="budget-command-copy">
          <p class="panel-kicker">MONTHLY ALLOCATION // 本月预算总额度</p>
          <p class="budget-total-big sensitive" role="img" aria-label="本月预算总额度 ${formatMoney(summary.budgetCents)}">
            <span class="currency" aria-hidden="true">¥</span><span aria-hidden="true">${totalParts.whole}</span><span class="decimal" aria-hidden="true">.${totalParts.fraction}</span>
          </p>
          <div class="budget-command-meta">
            <span>已用 <b class="sensitive">${formatMoney(summary.expenseCents)}</b></span>
            <span>额度 <b class="sensitive">${formatMoney(summary.budgetCents)}</b></span>
            <span class="remaining">${budgetConfigured ? `剩余 <b class="sensitive">${summary.remainingCents >= 0 ? formatMoney(summary.remainingCents) : `−${formatMoney(-summary.remainingCents)}`}</b>` : '尚未设置预算'}</span>
          </div>
          <div class="budget-bar${tone}" role="img" aria-label="预算使用率 ${usageText}；时间进度 ${formatPercent(summary.timePct)}">
            <span class="budget-bar-fill" style="--usage:${spendPct.toFixed(1)}%"></span>
            <span class="budget-bar-time" style="--time:${Math.max(0, Math.min(100, summary.timePct)).toFixed(1)}%" title="时间进度 ${formatPercent(summary.timePct)}"></span>
          </div>
          <div class="budget-bar-legend">
            <span><i aria-hidden="true"></i>预算已用 ${usageText}</span>
            <span><i class="is-time" aria-hidden="true"></i>时间进度 ${formatPercent(summary.timePct)}（第 ${summary.elapsedDays} / ${summary.daysInMonth} 天）</span>
          </div>
          ${budgetCallout(summary)}
          <div class="budget-command-actions">
            <button type="button" class="btn btn-primary" data-action="edit-budgets"><svg class="icon" aria-hidden="true"><use href="#ic-edit"></use></svg>调整预算</button>
            <a class="btn btn-ghost" href="#/ledger">查看本月流水<svg class="icon" aria-hidden="true"><use href="#ic-arrow"></use></svg></a>
          </div>
        </div>
        <div class="budget-command-visual">
          ${dialMarkup(summary.usagePct, { label: '整体使用率', sub: budgetConfigured ? 'UTILIZATION' : 'NO LIMIT SET', large: true })}
          <span class="budget-dial-caption">${budgetConfigured ? `${formatPercent(summary.timePct)} TIME ELAPSED` : 'NO BUDGET CONFIGURED'}</span>
        </div>
      </section>
      ${alertMarkup}
      <div class="section-heading">
        <div>
          <p class="panel-kicker">CATEGORY LIMITS // 分类额度</p>
          <h2>分类预算运行情况</h2>
        </div>
        <span class="section-note">80% WARN LINE // 8 EXPENSE CATEGORIES</span>
      </div>
      <div class="budget-grid">${cards}</div>
      <div class="budget-rule">
        <svg class="icon" aria-hidden="true"><use href="#ic-shield"></use></svg>
        <p><strong>运行规则</strong>　分类额度按自然月循环，流水保存后即时计入。使用率达到 80% 进入预警，超出 100% 标记为超支。总额度等于所有分类额度之和；预算为每月沿用的计划额度，调整后各月统一按新额度计算，历史流水不会被修改。</p>
      </div>
      ${pageFooter()}
    </div>`;
}

/* -------------------------------------------------------------------------- */
/* Data vault                                                                 */
/* -------------------------------------------------------------------------- */

function renderData() {
  const bytes = new Blob([JSON.stringify(state)]).size;
  const configuredCount = EXPENSE_CATEGORIES.filter((category) => (state.budgets[category.id] || 0) > 0).length;
  const totalRecords = state.transactions.length;
  const isEmpty = totalRecords === 0 && totalBudgetCents(state) === 0;
  const lastExport = state.lastExportAt ? formatDateDot(state.lastExportAt) : '尚未导出';
  const lastExportTitle = state.lastExportAt ? `${formatDateDot(state.lastExportAt)} ${formatClock(state.lastExportAt)}` : '尚未导出完整备份';

  return `
    <div class="page page--data">
      ${pageHeading({
        kicker: 'VAULT DECK // 04',
        title: '数据保险库', en: 'DATA VAULT',
        sub: '导出、导入与重置。你的账本从不离开这台设备，除非你亲手带走它。',
        aside: '',
      })}
      ${demoBanner()}
      <div class="data-grid">
        <section class="panel vault-panel" aria-labelledby="vault-title">
          <div class="vault-hero">
            <span class="vault-icon" aria-hidden="true"><svg class="icon"><use href="#ic-shield"></use></svg></span>
            <div class="vault-copy">
              <p class="panel-kicker">LOCAL STORAGE // PRIVATE BY DESIGN</p>
              <h2 id="vault-title">你的账本，只留在这台设备。</h2>
              <p>没有账号，没有云端数据库，也没有统计脚本。流水与预算保存在当前浏览器的本地存储里，断网后也能继续使用。</p>
            </div>
          </div>
          <dl class="vault-stats">
            <div><dt>流水总数 / RECORDS</dt><dd>${totalRecords}<small>条</small></dd></div>
            <div><dt>本地占用 / LOCAL SIZE</dt><dd>${formatFileSize(bytes)}</dd></div>
            <div><dt>数据版本 / SCHEMA</dt><dd>v${state.version}.0</dd></div>
            <div><dt title="${escapeHtml(lastExportTitle)}">最近完整备份 / BACKUP</dt><dd class="vault-date" title="${escapeHtml(lastExportTitle)}">${lastExport}</dd></div>
          </dl>
          <div class="vault-boundary">
            <svg class="icon" aria-hidden="true"><use href="#ic-alert"></use></svg>
            <p><strong>请记住：</strong>清除浏览器站点数据、更换设备或使用无痕窗口都可能导致账本丢失。本应用不保存云端副本，请定期导出 JSON 备份并妥善保管。</p>
          </div>
        </section>

        <section class="panel transfer-panel" aria-labelledby="transfer-title">
          <header class="panel-head">
            <div>
              <p class="panel-kicker">BACKUP &amp; TRANSFER // 备份与迁移</p>
              <h2 class="panel-title" id="transfer-title">带走你的数据</h2>
            </div>
            <span class="panel-link" aria-hidden="true">${configuredCount} LIMITS</span>
          </header>
          <div class="transfer-list">
            <div class="transfer-row">
              <span class="transfer-icon" aria-hidden="true"><svg class="icon"><use href="#ic-download"></use></svg></span>
              <div><h3>完整备份 <small>JSON</small></h3><p>包含全部流水、预算与账簿状态，可在本应用或其他设备上完整恢复。</p></div>
              <button type="button" class="btn btn-secondary" data-action="export-json">导出 JSON</button>
            </div>
            <div class="transfer-row">
              <span class="transfer-icon" aria-hidden="true"><svg class="icon"><use href="#ic-file"></use></svg></span>
              <div><h3>明细表格 <small>CSV</small></h3><p>全部流水的日期、分类、金额与备注，可用 Excel、Numbers 等表格软件打开。</p></div>
              <button type="button" class="btn btn-ghost" data-action="export-csv">导出 CSV</button>
            </div>
            <div class="transfer-row">
              <span class="transfer-icon" aria-hidden="true"><svg class="icon"><use href="#ic-upload"></use></svg></span>
              <div><h3>从备份恢复 <small>IMPORT JSON</small></h3><p>读取此前导出的 JSON 备份。导入会完整替换当前本地账簿，操作前会二次确认。</p></div>
              <button type="button" class="btn btn-ghost" data-action="import-backup">导入备份</button>
            </div>
          </div>
        </section>
      </div>

      <section class="panel reset-panel" aria-labelledby="reset-title">
        <header class="panel-head">
          <div>
            <p class="panel-kicker">RESET PROTOCOL // 账簿重置</p>
            <h2 class="panel-title" id="reset-title">演示与空白账簿</h2>
          </div>
          <span class="panel-link" aria-hidden="true">${state.isDemo ? 'DEMO FEED ACTIVE' : 'LOCAL LEDGER'}</span>
        </header>
        <div class="reset-actions">
          ${state.isDemo
            ? `<div class="reset-action">
                <div class="reset-copy"><h3>开始正式记账</h3><p>清空全部演示流水并将预算归零，切换为一张空白账簿。</p></div>
                <button type="button" class="btn btn-secondary" data-action="clear-demo">清空演示</button>
              </div>`
            : `<div class="reset-action">
                <div class="reset-copy"><h3>预览演示账簿</h3><p>载入当前月与上月的样例流水和预算，查看完整看板。会替换现有账簿。</p></div>
                <button type="button" class="btn btn-ghost" data-action="restore-demo">载入演示</button>
              </div>`}
          <div class="reset-action">
            <div class="reset-copy"><h3>清空全部数据</h3><p>删除当前浏览器中的全部流水与预算，不可撤销。建议先导出备份。</p></div>
            <button type="button" class="btn btn-danger-outline" data-action="clear-all"${isEmpty ? ' disabled' : ''}>清空数据</button>
          </div>
        </div>
      </section>
      ${pageFooter()}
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
  const valid = categories.some((category) => category.id === selectedId);
  const selected = valid ? selectedId : categories[0].id;
  els.txCategory.value = selected;
  els.txCategoryPicker.innerHTML = categories.map((category) => `
    <button type="button" class="cat-option${category.id === selected ? ' is-selected' : ''}" data-tx-category="${category.id}" style="--cat:${category.color}" aria-pressed="${category.id === selected}">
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
  const stillValid = categoriesFor(type).some((category) => category.id === current);
  renderTxPicker(type, stillValid ? current : categoriesFor(type)[0].id);
}

function setTxVisibleError(message) {
  els.txError.textContent = message || '';
  els.txError.hidden = !message;
}

function openTxDialog(id = null) {
  const now = new Date();
  editingId = null;
  fillPaymentOptions();
  if (id) {
    const tx = state.transactions.find((item) => item.id === id);
    if (!tx) {
      showToast('未找到这条流水，可能已经被删除。', 'error');
      return;
    }
    editingId = tx.id;
    els.txDialogCode.textContent = 'EDIT RECORD // MODIFY';
    els.txDialogTitle.textContent = '编辑流水';
    els.txSubmitLabel.textContent = '保存修改';
    els.txAmount.value = centsToInput(tx.amountCents);
    els.txDate.value = tx.date;
    els.txNote.value = tx.note || '';
    els.txPayment.value = PAYMENT_METHODS.some((method) => method.id === tx.payment) ? tx.payment : 'other';
    setTxType(tx.type);
    renderTxPicker(tx.type, tx.category);
  } else {
    els.txDialogCode.textContent = 'NEW RECORD // INPUT';
    els.txDialogTitle.textContent = '记一笔';
    els.txSubmitLabel.textContent = '保存流水';
    els.txAmount.value = '';
    els.txDate.value = defaultDateForMonth();
    els.txNote.value = '';
    els.txPayment.value = 'wechat';
    setTxType('expense');
  }
  setTxVisibleError('');
  els.txAmount.removeAttribute('aria-invalid');
  els.txDate.removeAttribute('aria-invalid');
  els.txNote.removeAttribute('aria-invalid');
  els.txNoteCount.textContent = `${els.txNote.value.length} / 80`;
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
  els.txNote.removeAttribute('aria-invalid');

  const type = els.txType.value === 'income' ? 'income' : 'expense';
  const cents = parseAmountToCents(els.txAmount.value);
  const date = els.txDate.value;
  const category = els.txCategory.value;
  const payment = PAYMENT_METHODS.some((method) => method.id === els.txPayment.value) ? els.txPayment.value : 'other';
  const note = els.txNote.value.trim().slice(0, 80);

  if (cents == null) {
    setTxVisibleError('请输入有效金额：金额需大于 0，且最多保留两位小数。');
    els.txAmount.setAttribute('aria-invalid', 'true');
    els.txAmount.focus();
    return;
  }
  if (!isDateISO(date)) {
    setTxVisibleError('请选择有效的日期。');
    els.txDate.setAttribute('aria-invalid', 'true');
    els.txDate.focus();
    return;
  }
  if (!getCategory(type, category)) {
    setTxVisibleError('请选择一个有效的收支分类。');
    document.querySelector('.cat-option.is-selected')?.focus();
    return;
  }
  if (note.length > 80) {
    setTxVisibleError('备注最多 80 个字符。');
    els.txNote.setAttribute('aria-invalid', 'true');
    els.txNote.focus();
    return;
  }

  const draft = structuredClone(state);
  let message;
  const previousMonth = ui.month;
  if (editingId) {
    const index = draft.transactions.findIndex((item) => item.id === editingId);
    if (index < 0) {
      setTxVisibleError('这条流水已不存在，请关闭窗口后重试。');
      return;
    }
    draft.transactions[index] = { ...draft.transactions[index], type, amountCents: cents, category, date, note, payment };
    message = '流水已更新';
  } else {
    draft.transactions.push({ id: generateId(), type, amountCents: cents, category, date, note, payment, createdAt: new Date().toISOString() });
    message = type === 'expense' ? `已记录支出 ${formatMoney(cents)}` : `已记录收入 ${formatMoney(cents)}`;
  }

  const targetMonth = date.slice(0, 7);
  ui.month = targetMonth;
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
    <label class="budget-field" for="budget-input-${category.id}" style="--cat:${category.color}">
      <svg class="icon" aria-hidden="true"><use href="#ic-${category.icon}"></use></svg>
      <span class="budget-field-copy"><strong>${category.label}</strong><small>${category.code}</small></span>
      <span class="budget-input-wrap"><span aria-hidden="true">¥</span><input id="budget-input-${category.id}" data-budget-input="${category.id}" type="text" inputmode="decimal" autocomplete="off" placeholder="未设置" maxlength="14" value="${escapeHtml(centsToBudgetInput(state.budgets[category.id] || 0))}" aria-label="${category.label}月度预算"></span>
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
    els.budgetError.textContent = `「${invalidLabel}」的预算格式不正确：请输入不小于 0 的金额，最多保留两位小数，或留空表示不设限额。`;
    els.budgetError.hidden = false;
    invalidInput.focus();
    return;
  }
  const draft = structuredClone(state);
  draft.budgets = budgets;
  if (!commit(draft, { message: '预算额度已更新', kind: 'success' })) return;
  els.budgetDialog.close();
}

/* -------------------------------------------------------------------------- */
/* Ledger actions                                                             */
/* -------------------------------------------------------------------------- */

async function deleteTransaction(id) {
  const tx = state.transactions.find((item) => item.id === id);
  if (!tx) return;
  const category = getCategory(tx.type, tx.category);
  const title = tx.note || category.label;
  const ok = await askConfirm({
    title: '删除这条流水？',
    code: 'DELETE // TRANSACTION',
    message: `「${title}」\n${tx.date} · ${category.label} · ${formatMoney(tx.amountCents)}\n\n删除后可在底部通知中点击「撤销」恢复。`,
    confirmLabel: '删除流水',
    danger: true,
  });
  if (!ok) return;
  const snapshot = structuredClone(tx);
  const draft = structuredClone(state);
  draft.transactions = draft.transactions.filter((item) => item.id !== id);
  if (!commit(draft)) return;
  showToast(`已删除流水：${title}`, 'info', {
    duration: 6500,
    undo: {
      label: '撤销',
      run: () => {
        if (state.transactions.some((item) => item.id === snapshot.id)) return;
        const rollback = structuredClone(state);
        rollback.transactions.push(snapshot);
        if (commit(rollback, { message: '已恢复被删除的流水', kind: 'success' })) updateChrome();
      },
    },
  });
}

async function clearDemoLedger() {
  const ok = await askConfirm({
    title: '清空演示账簿？',
    code: 'DEMO // PURGE',
    message: '将移除全部演示流水，并将各分类预算归零，切换为一张空白账簿。\n\n如果这是你第一次正式记账，这会是一个干净的起点；此操作不可撤销。',
    confirmLabel: '清空并开始记账',
    danger: true,
  });
  if (!ok) return;
  resetUiAfterLedgerSwap();
  updateChrome();
  commit(createEmptyState(new Date()), { message: '已切换为空白账簿，开始记录你的第一笔流水吧。', kind: 'success' });
}

async function restoreDemoLedger() {
  const ok = await askConfirm({
    title: '载入演示账簿？',
    code: 'DEMO // RESTORE',
    message: '载入当前月及上月的样例流水、预算与统计，用于预览完整看板。\n\n这会替换当前浏览器里的全部流水与预算设置，原数据无法找回。',
    confirmLabel: '载入演示账簿',
    danger: true,
  });
  if (!ok) return;
  resetUiAfterLedgerSwap();
  updateChrome();
  commit(createDemoState(new Date()), { message: '演示账簿已载入，可在「数据」页随时清空。', kind: 'success' });
}

async function clearAllLedger() {
  if (state.transactions.length === 0 && totalBudgetCents(state) === 0) return;
  const ok = await askConfirm({
    title: '清空全部本地数据？',
    code: 'PURGE // ALL LOCAL DATA',
    message: `将永久删除 ${state.transactions.length} 条流水与所有分类预算设置。\n\n此操作不可撤销。建议先到本页上方导出 JSON 完整备份。`,
    confirmLabel: '永久清空',
    danger: true,
  });
  if (!ok) return;
  resetUiAfterLedgerSwap();
  updateChrome();
  commit(createEmptyState(new Date()), { message: '全部本地流水与预算已清空。', kind: 'success' });
}

/* -------------------------------------------------------------------------- */
/* Files: export / import                                                     */
/* -------------------------------------------------------------------------- */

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
  const text = JSON.stringify(payload, null, 2);
  downloadBlob(`deepblue-ledger-backup-${fileStamp(now)}.json`, new Blob([text], { type: 'application/json;charset=utf-8' }));
  const draft = structuredClone(state);
  draft.lastExportAt = now.toISOString();
  commit(draft, { message: `完整备份已导出：${state.transactions.length} 条流水`, kind: 'success' });
}

function exportCsv() {
  const now = new Date();
  const text = `\uFEFF${toCSV(state)}`;
  downloadBlob(`deepblue-ledger-transactions-${fileStamp(now)}.csv`, new Blob([text], { type: 'text/csv;charset=utf-8' }));
  showToast(`CSV 明细已导出：${state.transactions.length} 条流水`, 'success');
}

async function handleImportFile() {
  const file = els.importFile.files?.[0];
  els.importFile.value = '';
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    showToast('备份文件超过 8 MB，已拒绝导入。请确认选择了正确的 JSON 备份。', 'error', { duration: 5500 });
    return;
  }
  let text;
  try {
    text = await file.text();
  } catch {
    showToast('读取备份文件失败，请重新选择文件。', 'error');
    return;
  }
  let imported;
  try {
    imported = parseImport(text, new Date());
  } catch (error) {
    showToast(`导入失败：${error.message}`, 'error', { duration: 6500 });
    return;
  }
  const ok = await askConfirm({
    title: '用备份替换当前账簿？',
    code: 'IMPORT // RESTORE',
    message: `这份备份包含 ${imported.transactions.length} 条流水，最近一笔日期为 ${imported.transactions.length > 0 ? imported.transactions.map((tx) => tx.date).sort().at(-1) : '—'}。\n\n导入会完整替换当前浏览器里的账簿。如需保留当前数据，请先取消并导出备份。`,
    confirmLabel: '确认导入并替换',
    danger: false,
  });
  if (!ok) return;
  const latestMonth = imported.transactions.map((tx) => tx.date.slice(0, 7)).sort().at(-1);
  resetUiAfterLedgerSwap();
  if (latestMonth) ui.month = latestMonth;
  updateChrome();
  commit(imported, { message: `已导入 ${imported.transactions.length} 条流水${imported.isDemo ? '（演示账簿）' : ''}`, kind: 'success' });
}

/* -------------------------------------------------------------------------- */
/* Event wiring                                                               */
/* -------------------------------------------------------------------------- */

async function handleAction(element) {
  const action = element.dataset.action;
  switch (action) {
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
    case 'toggle-privacy':
      applyPrivacy(!ui.privacy);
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
    const results = document.getElementById('ledger-results');
    if (results) results.innerHTML = ledgerResultsMarkup();
    updateLedgerResetButton();
  });

  els.main.addEventListener('change', (event) => {
    if (event.target.id === 'ledger-category') {
      ui.filters.category = event.target.value;
      syncLedgerFilterControls();
    } else if (event.target.id === 'ledger-sort') {
      ui.filters.sort = event.target.value;
      syncLedgerFilterControls();
    }
  });

  els.txForm.addEventListener('submit', handleTxSubmit);
  els.txForm.addEventListener('input', (event) => {
    if (event.target === els.txNote) els.txNoteCount.textContent = `${els.txNote.value.length} / 80`;
    if (event.target === els.txAmount || event.target === els.txDate || event.target === els.txNote) {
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
  els.budgetDialog.addEventListener('close', () => {
    els.budgetError.hidden = true;
  });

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

  window.addEventListener('beforeunload', () => {
    if (els.txDialog.open) els.txDialog.close();
    if (els.budgetDialog.open) els.budgetDialog.close();
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* Offline caching is an enhancement; the app still works without it. */
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

state = loadState();
ui = loadUi();
buildNavigation();
fillPaymentOptions();
wireEvents();
updateChrome();
renderPage();
registerServiceWorker();
if (bootNotice) window.setTimeout(() => showToast(bootNotice, 'error', { duration: 7000 }), 120);
