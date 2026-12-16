/*
 * 日常账本 — core.js
 * Pure data model, statistics, validation and backup helpers.
 * No DOM, no network. Imported by app.js and Node's test runner.
 */

export const APP_NAME = '日常账本';
const LEGACY_APP_NAMES = ['DeepBlue Ledger'];
export const DATA_VERSION = 1;
export const STORAGE_KEY = 'deepblue-ledger:v1';
export const UI_KEY = 'deepblue-ledger:ui:v1';
export const MAX_AMOUNT_CENTS = 999_999_999_999;
export const CURRENCY = '¥';

export const EXPENSE_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'food', label: '餐饮', en: 'FOOD', code: 'F-01', color: '#4fe6ff', icon: 'food' }),
  Object.freeze({ id: 'transit', label: '交通', en: 'TRANSIT', code: 'T-02', color: '#8fa8ff', icon: 'transit' }),
  Object.freeze({ id: 'shopping', label: '购物', en: 'SHOPPING', code: 'S-03', color: '#ffb86b', icon: 'shopping' }),
  Object.freeze({ id: 'housing', label: '居住', en: 'HOUSING', code: 'H-04', color: '#4a8cff', icon: 'housing' }),
  Object.freeze({ id: 'fun', label: '娱乐', en: 'LEISURE', code: 'L-05', color: '#ff82ad', icon: 'fun' }),
  Object.freeze({ id: 'health', label: '医疗', en: 'HEALTH', code: 'M-06', color: '#55f0c0', icon: 'health' }),
  Object.freeze({ id: 'learning', label: '学习', en: 'LEARNING', code: 'E-07', color: '#ffd46a', icon: 'learning' }),
  Object.freeze({ id: 'other', label: '其他', en: 'MISC', code: 'X-08', color: '#91a4c4', icon: 'other' }),
]);

export const INCOME_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'salary', label: '工资', en: 'SALARY', code: 'I-01', color: '#57efb6', icon: 'salary' }),
  Object.freeze({ id: 'freelance', label: '副业', en: 'SIDE HUSTLE', code: 'I-02', color: '#4fe6ff', icon: 'freelance' }),
  Object.freeze({ id: 'investment', label: '理财', en: 'INVESTMENT', code: 'I-03', color: '#ffd46a', icon: 'investment' }),
  Object.freeze({ id: 'gift', label: '礼金', en: 'GIFT', code: 'I-04', color: '#ff82ad', icon: 'gift' }),
  Object.freeze({ id: 'refund', label: '退款', en: 'REFUND', code: 'I-05', color: '#8fa8ff', icon: 'refund' }),
  Object.freeze({ id: 'other_income', label: '其他', en: 'OTHER', code: 'I-06', color: '#91a4c4', icon: 'other_income' }),
]);

export const PAYMENT_METHODS = Object.freeze([
  Object.freeze({ id: 'wechat', label: '微信支付' }),
  Object.freeze({ id: 'alipay', label: '支付宝' }),
  Object.freeze({ id: 'card', label: '银行卡' }),
  Object.freeze({ id: 'cash', label: '现金' }),
  Object.freeze({ id: 'other', label: '其他' }),
]);

export const ROUTES = Object.freeze(['overview', 'ledger', 'budget', 'data']);

const EXPENSE_MAP = new Map(EXPENSE_CATEGORIES.map((c) => [c.id, c]));
const INCOME_MAP = new Map(INCOME_CATEGORIES.map((c) => [c.id, c]));
const PAYMENT_MAP = new Map(PAYMENT_METHODS.map((c) => [c.id, c]));

export function getCategory(type, id) {
  return (type === 'income' ? INCOME_MAP : EXPENSE_MAP).get(id) || null;
}
export function categoriesFor(type) {
  return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}
export function paymentLabel(id) {
  return PAYMENT_MAP.get(id)?.label || '其他';
}

/* ------------------------------------------------------------------ */
/* Dates and formatting                                                */
/* ------------------------------------------------------------------ */

const pad2 = (value) => String(value).padStart(2, '0');

export function toLocalISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new Error('无效的日期');
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export const todayISO = toLocalISO;
export function currentMonth(date = new Date()) {
  return toLocalISO(date).slice(0, 7);
}

export function isMonthKey(value) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && Number(value.slice(0, 4)) >= 1900 && Number(value.slice(0, 4)) <= 2199;
}

export function isDateISO(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1900 || y > 2199) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

export function monthDays(month) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

export function shiftMonth(month, delta) {
  const [year, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(year, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

/** Display as 2026 // 12 */
export function monthCode(month) {
  return month.replace('-', ' // ');
}

/** Display as 2026 年 12 月 */
export function monthLabelCN(month) {
  const [year, m] = month.split('-').map(Number);
  return `${year} 年 ${m} 月`;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function weekdayCN(dateISO) {
  if (!isDateISO(dateISO)) return '';
  const [y, m, d] = dateISO.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** Display as 12 月 16 日 */
export function dayLabelCN(dateISO) {
  const [, m, d] = dateISO.split('-').map(Number);
  return `${m} 月 ${d} 日`;
}

export function shortDate(dateISO) {
  const [, m, d] = dateISO.split('-');
  return `${Number(m)}/${Number(d)}`;
}

const integerFormatter = new Intl.NumberFormat('en-US');
const compactFormatter = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

/** 123456 -> ¥1,234.56. `signed` adds a plus sign to positive numbers. */
export function formatMoney(cents, { signed = false, symbol = true } = {}) {
  const n = Number.isFinite(cents) ? Math.round(cents) : 0;
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const fraction = pad2(abs % 100);
  const minus = n < 0 ? '−' : signed && n > 0 ? '+' : '';
  return `${minus}${symbol ? CURRENCY : ''}${integerFormatter.format(whole)}.${fraction}`;
}

/** Compact axis labels: 850000 -> ¥8.5k, 120000000 -> ¥12万 */
export function formatMoneyCompact(cents) {
  const yuan = Math.abs(cents) / 100;
  if (yuan >= 10000) return `¥${compactFormatter.format(yuan / 10000)}万`;
  if (yuan >= 1000) return `¥${compactFormatter.format(yuan / 1000)}k`;
  return `¥${compactFormatter.format(yuan)}`;
}

export function formatPercent(value, digits = 1) {
  return value == null || !Number.isFinite(value) ? '—' : `${value.toFixed(digits)}%`;
}

export function centsToInput(cents) {
  return (Math.round(cents) / 100).toFixed(2);
}

export function centsToBudgetInput(cents) {
  if (!cents) return '';
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** Accepts "1,234.5", "¥ 88", "12.34"; returns integer cents or null. */
export function parseAmountToCents(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const cleaned = String(value).trim().replace(/[¥￥,\s]/g, '');
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{0,10})(?:\.(\d{1,2}))?$/);
  if (!match || (!match[1] && !match[2])) return null;
  const yen = Number(match[1] || '0');
  const fraction = Number((match[2] || '').padEnd(2, '0') || '0');
  const cents = yen * 100 + fraction;
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) return null;
  return cents;
}

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

export function generateId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    /* fall through to the time-based id */
  }
  return `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------------------------------------------------ */
/* Ledger statistics                                                   */
/* ------------------------------------------------------------------ */

export function transactionsInMonth(state, month) {
  return state.transactions.filter((tx) => tx.date.slice(0, 7) === month);
}

export function sortByNewest(transactions) {
  return [...transactions].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    const byCreated = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    if (byCreated !== 0) return byCreated;
    return String(b.id).localeCompare(String(a.id));
  });
}

export function totalBudgetCents(state) {
  return EXPENSE_CATEGORIES.reduce((sum, category) => sum + (state.budgets?.[category.id] || 0), 0);
}

export function elapsedDaysInMonth(month, now = new Date()) {
  const today = currentMonth(now);
  if (month > today) return 0;
  if (month === today) return now.getDate();
  return monthDays(month);
}

export function monthTotals(state, month) {
  let expenseCents = 0;
  let incomeCents = 0;
  let transactionCount = 0;
  for (const tx of state.transactions) {
    if (tx.date.slice(0, 7) !== month) continue;
    transactionCount += 1;
    if (tx.type === 'income') incomeCents += tx.amountCents;
    else expenseCents += tx.amountCents;
  }
  return {
    expenseCents,
    incomeCents,
    netCents: incomeCents - expenseCents,
    transactionCount,
  };
}

export function budgetStatuses(state, month) {
  const spentByCategory = new Map();
  const countByCategory = new Map();
  for (const tx of state.transactions) {
    if (tx.type !== 'expense' || tx.date.slice(0, 7) !== month) continue;
    spentByCategory.set(tx.category, (spentByCategory.get(tx.category) || 0) + tx.amountCents);
    countByCategory.set(tx.category, (countByCategory.get(tx.category) || 0) + 1);
  }
  return EXPENSE_CATEGORIES.map((category) => {
    const budgetCents = state.budgets?.[category.id] || 0;
    const spentCents = spentByCategory.get(category.id) || 0;
    let status = 'unset';
    let pct = null;
    if (budgetCents > 0) {
      pct = (spentCents / budgetCents) * 100;
      if (spentCents > budgetCents) status = 'over';
      else if (pct >= 80) status = 'warn';
      else status = 'ok';
    }
    return {
      ...category,
      budgetCents,
      spentCents,
      remainingCents: budgetCents - spentCents,
      pct,
      status,
      txCount: countByCategory.get(category.id) || 0,
    };
  });
}

export function summarizeMonth(state, month, now = new Date()) {
  const totals = monthTotals(state, month);
  const prev = monthTotals(state, shiftMonth(month, -1));
  const budgetCents = totalBudgetCents(state);
  const days = monthDays(month);
  const elapsedDays = elapsedDaysInMonth(month, now);
  const statuses = budgetStatuses(state, month);
  const watching = statuses.filter((s) => s.status === 'warn' || s.status === 'over');
  const overCount = statuses.filter((s) => s.status === 'over').length;
  return {
    ...totals,
    budgetCents,
    remainingCents: budgetCents - totals.expenseCents,
    usagePct: budgetCents > 0 ? (totals.expenseCents / budgetCents) * 100 : null,
    savingsRatePct: totals.incomeCents > 0 ? (totals.netCents / totals.incomeCents) * 100 : null,
    daysInMonth: days,
    elapsedDays,
    timePct: (elapsedDays / days) * 100,
    averageDailyCents: elapsedDays > 0 ? Math.round(totals.expenseCents / elapsedDays) : null,
    expenseDeltaPct: prev.expenseCents > 0 ? ((totals.expenseCents - prev.expenseCents) / prev.expenseCents) * 100 : null,
    incomeDeltaPct: prev.incomeCents > 0 ? ((totals.incomeCents - prev.incomeCents) / prev.incomeCents) * 100 : null,
    netDeltaPct: prev.netCents > 0 ? ((totals.netCents - prev.netCents) / prev.netCents) * 100 : null,
    prevExpenseCents: prev.expenseCents,
    prevIncomeCents: prev.incomeCents,
    prevNetCents: prev.netCents,
    prevTransactionCount: prev.transactionCount,
    statuses,
    warningCount: watching.length,
    overCount,
  };
}

export function categoryBreakdown(state, month) {
  const totals = new Map();
  let total = 0;
  for (const tx of state.transactions) {
    if (tx.type !== 'expense' || tx.date.slice(0, 7) !== month) continue;
    totals.set(tx.category, (totals.get(tx.category) || 0) + tx.amountCents);
    total += tx.amountCents;
  }
  return EXPENSE_CATEGORIES.map((category, order) => ({
    ...category,
    order,
    cents: totals.get(category.id) || 0,
    pct: total > 0 ? ((totals.get(category.id) || 0) / total) * 100 : 0,
  }))
    .filter((row) => row.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.order - b.order);
}

export function expenseByDay(state, month) {
  const days = monthDays(month);
  const buckets = Array.from({ length: days }, () => 0);
  for (const tx of state.transactions) {
    if (tx.type !== 'expense' || tx.date.slice(0, 7) !== month) continue;
    const day = Number(tx.date.slice(8, 10));
    if (day >= 1 && day <= days) buckets[day - 1] += tx.amountCents;
  }
  return buckets;
}

/** Merge categories after the top `limit` into one slice, used by the donut chart. */
export function collapseBreakdown(rows, limit = 5) {
  if (rows.length <= limit) return rows;
  const top = rows.slice(0, limit);
  const rest = rows.slice(limit);
  const restCents = rest.reduce((sum, row) => sum + row.cents, 0);
  const restPct = rest.reduce((sum, row) => sum + row.pct, 0);
  return [
    ...top,
    { id: 'rest', label: '其余类别', en: 'OTHERS', color: '#617795', code: 'R-99', cents: restCents, pct: restPct, isRest: true, count: rest.length },
  ];
}

/* ------------------------------------------------------------------ */
/* State creation, import and export                                   */
/* ------------------------------------------------------------------ */

export function createEmptyState(now = new Date()) {
  const budgets = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.id, 0]));
  const stamp = now.toISOString();
  return {
    version: DATA_VERSION,
    createdAt: stamp,
    updatedAt: stamp,
    isDemo: false,
    lastExportAt: null,
    budgets,
    transactions: [],
  };
}

export const DEMO_BUDGETS = Object.freeze({
  food: 180_000,
  transit: 40_000,
  shopping: 140_000,
  housing: 360_000,
  fun: 24_000,
  health: 40_000,
  learning: 50_000,
  other: 66_000,
});

/* [day, category, amountCents, note, payment] */
const DEMO_CURRENT_EXPENSES = [
  [1, 'food', 1200, '早餐 · 豆浆油条', 'wechat'],
  [1, 'transit', 600, '地铁通勤', 'alipay'],
  [2, 'housing', 320000, '房租', 'card'],
  [2, 'food', 16850, '超市采购', 'wechat'],
  [3, 'food', 2600, '公司楼下咖啡', 'wechat'],
  [3, 'transit', 600, '地铁通勤', 'alipay'],
  [3, 'shopping', 7990, '日用补给', 'alipay'],
  [4, 'food', 3800, '午餐 · 轻食', 'wechat'],
  [4, 'transit', 600, '地铁通勤', 'alipay'],
  [5, 'fun', 7800, '周末电影票', 'alipay'],
  [5, 'food', 18600, '朋友聚餐', 'wechat'],
  [6, 'shopping', 49900, '机械键盘', 'card'],
  [6, 'food', 1500, '早餐 · 饭团', 'wechat'],
  [6, 'transit', 3800, '加班打车', 'wechat'],
  [7, 'food', 14230, '生鲜采购', 'wechat'],
  [7, 'learning', 8900, '技术书《系统设计》', 'alipay'],
  [8, 'fun', 6800, '游戏月卡', 'wechat'],
  [8, 'food', 3200, '午餐 · 简餐', 'wechat'],
  [8, 'health', 6800, '药店 · 维生素', 'alipay'],
  [9, 'housing', 18000, '水电燃气', 'alipay'],
  [9, 'transit', 600, '地铁通勤', 'alipay'],
  [9, 'food', 3400, '午餐 · 简餐', 'wechat'],
  [9, 'other', 6200, '打印资料', 'wechat'],
  [10, 'food', 20930, '生鲜采购', 'wechat'],
  [10, 'transit', 600, '地铁通勤', 'alipay'],
  [10, 'fun', 2500, '视频会员', 'alipay'],
  [10, 'learning', 19900, '线上课程', 'card'],
  [11, 'food', 4200, '晚餐外卖', 'wechat'],
  [11, 'transit', 3800, '雨夜打车', 'wechat'],
  [12, 'shopping', 39900, '冬装外套', 'card'],
  [12, 'food', 2800, '手冲咖啡', 'wechat'],
  [12, 'transit', 600, '地铁通勤', 'alipay'],
  [13, 'transit', 600, '地铁通勤', 'alipay'],
  [13, 'fun', 10700, 'Livehouse 门票', 'alipay'],
  [13, 'food', 4500, '豚骨拉面', 'wechat'],
  [14, 'food', 20340, '超市采购', 'wechat'],
  [15, 'food', 1200, '早餐 · 包子', 'wechat'],
  [15, 'transit', 600, '地铁通勤', 'alipay'],
  [15, 'other', 2600, '快递寄件', 'wechat'],
  [16, 'shopping', 5990, '家居收纳', 'alipay'],
  [16, 'food', 2400, '手作贝果', 'wechat'],
];

const DEMO_CURRENT_INCOMES = [
  [5, 'salary', 1280000, '当月薪资', 'card'],
  [11, 'freelance', 120000, '品牌设计外包尾款', 'alipay'],
];

const DEMO_PREVIOUS_EXPENSES = [
  [1, 'food', 3600, '周末早午餐', 'wechat'],
  [2, 'housing', 320000, '房租', 'card'],
  [2, 'food', 15860, '超市采购', 'wechat'],
  [3, 'food', 2800, '公司楼下咖啡', 'wechat'],
  [3, 'transit', 600, '地铁通勤', 'alipay'],
  [4, 'food', 4200, '午餐 · 轻食', 'wechat'],
  [4, 'transit', 600, '地铁通勤', 'alipay'],
  [4, 'shopping', 8990, '日用品补货', 'alipay'],
  [5, 'food', 21400, '朋友聚餐', 'wechat'],
  [6, 'food', 6540, '生鲜采购', 'wechat'],
  [6, 'transit', 3800, '加班打车', 'wechat'],
  [6, 'learning', 6900, '电子书两册', 'alipay'],
  [7, 'fun', 7800, '周末电影票', 'alipay'],
  [8, 'food', 17650, '超市采购', 'wechat'],
  [9, 'housing', 16800, '水电燃气', 'alipay'],
  [9, 'other', 8000, '打印与装订', 'wechat'],
  [10, 'food', 3900, '午餐 · 简餐', 'wechat'],
  [10, 'transit', 600, '地铁通勤', 'alipay'],
  [11, 'shopping', 39900, '降噪耳机', 'card'],
  [11, 'shopping', 32900, '冬季床品', 'card'],
  [11, 'fun', 5800, '独立游戏', 'wechat'],
  [12, 'food', 4800, '晚餐外卖', 'wechat'],
  [12, 'transit', 600, '地铁通勤', 'alipay'],
  [13, 'health', 5800, '感冒药', 'alipay'],
  [14, 'food', 2200, '手冲咖啡', 'wechat'],
  [14, 'transit', 1200, '周末公交', 'alipay'],
  [15, 'fun', 12800, 'Livehouse 门票', 'alipay'],
  [16, 'food', 18930, '生鲜采购', 'wechat'],
  [16, 'other', 16000, '生日礼物', 'wechat'],
  [17, 'transit', 600, '地铁通勤', 'alipay'],
  [18, 'food', 3200, '午餐 · 简餐', 'wechat'],
  [18, 'shopping', 11900, '桌面收纳', 'alipay'],
  [19, 'learning', 16700, '在线课程', 'card'],
  [20, 'food', 12800, '日料晚餐', 'wechat'],
  [20, 'transit', 3800, '雨夜打车', 'wechat'],
  [22, 'fun', 4600, '视频会员', 'alipay'],
  [23, 'food', 6320, '超市采购', 'wechat'],
  [23, 'transit', 600, '地铁通勤', 'alipay'],
  [24, 'health', 6000, '体检挂号', 'card'],
  [25, 'food', 4650, '晚餐外卖', 'wechat'],
  [25, 'transit', 600, '地铁通勤', 'alipay'],
  [26, 'shopping', 8310, '保温杯', 'alipay'],
  [28, 'food', 21150, '朋友聚餐', 'wechat'],
  [28, 'transit', 3800, '周末打车', 'wechat'],
  [29, 'fun', 4500, '剧本杀', 'wechat'],
];

const DEMO_PREVIOUS_INCOMES = [[5, 'salary', 1280000, '当月薪资', 'card']];

function buildDemoTransactions(month, rows, incomes, maxDay, now) {
  const [year, m] = month.split('-').map(Number);
  const output = [];
  const push = (type, list, prefix) => {
    list.forEach(([rawDay, category, amountCents, note, payment], index) => {
      const day = Math.min(rawDay, maxDay);
      const date = `${month}-${pad2(day)}`;
      // Local start-of-day keeps sample records older than anything the user records today.
      const createdAt = new Date(year, m - 1, day, 0, 0, index).toISOString();
      output.push({
        id: `demo-${prefix}-${String(index + 1).padStart(2, '0')}`,
        type,
        amountCents,
        category,
        date,
        note,
        payment,
        createdAt,
      });
    });
  };
  push('expense', rows, `${month}-e`);
  push('income', incomes, `${month}-i`);
  return output;
}

export function createDemoState(now = new Date()) {
  const month = currentMonth(now);
  const previous = shiftMonth(month, -1);
  const transactions = [
    ...buildDemoTransactions(previous, DEMO_PREVIOUS_EXPENSES, DEMO_PREVIOUS_INCOMES, monthDays(previous), now),
    ...buildDemoTransactions(month, DEMO_CURRENT_EXPENSES, DEMO_CURRENT_INCOMES, Math.max(1, now.getDate()), now),
  ];
  const stamp = now.toISOString();
  return {
    version: DATA_VERSION,
    createdAt: stamp,
    updatedAt: stamp,
    isDemo: true,
    lastExportAt: null,
    budgets: { ...DEMO_BUDGETS },
    transactions,
  };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeState(raw, now = new Date()) {
  if (!isPlainObject(raw)) throw new Error('账簿数据的结构不正确。');
  if (raw.version !== DATA_VERSION) throw new Error('账簿版本不受支持，请使用本应用导出的备份文件。');
  if (!Array.isArray(raw.transactions)) throw new Error('账簿缺少流水列表。');
  if (raw.transactions.length > 50_000) throw new Error('流水数量超过 50,000 条上限。');
  if (!isPlainObject(raw.budgets)) throw new Error('账簿缺少预算配置。');

  const budgets = {};
  for (const category of EXPENSE_CATEGORIES) {
    const value = raw.budgets[category.id] ?? 0;
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT_CENTS) {
      throw new Error(`「${category.label}」的预算不是有效金额。`);
    }
    budgets[category.id] = value;
  }

  const ids = new Set();
  const transactions = raw.transactions.map((tx, index) => {
    if (!isPlainObject(tx)) throw new Error(`第 ${index + 1} 条流水的格式不正确。`);
    const type = tx.type;
    if (type !== 'expense' && type !== 'income') throw new Error(`第 ${index + 1} 条流水的收支类型不正确。`);
    if (!getCategory(type, tx.category)) throw new Error(`第 ${index + 1} 条流水的分类不正确。`);
    if (!isDateISO(tx.date)) throw new Error(`第 ${index + 1} 条流水的日期无效。`);
    if (!Number.isSafeInteger(tx.amountCents) || tx.amountCents <= 0 || tx.amountCents > MAX_AMOUNT_CENTS) {
      throw new Error(`第 ${index + 1} 条流水的金额无效。`);
    }
    let id = typeof tx.id === 'string' && tx.id.length > 0 && tx.id.length <= 80 ? tx.id : generateId();
    if (ids.has(id)) id = generateId();
    ids.add(id);
    const date = tx.date;
    const createdAt = typeof tx.createdAt === 'string' && tx.createdAt.length <= 64 && !Number.isNaN(Date.parse(tx.createdAt))
      ? tx.createdAt
      : new Date(now).toISOString();
    return {
      id,
      type,
      amountCents: tx.amountCents,
      category: tx.category,
      date,
      note: typeof tx.note === 'string' ? tx.note.slice(0, 80) : '',
      payment: PAYMENT_MAP.has(tx.payment) ? tx.payment : 'other',
      createdAt,
    };
  });

  const fallback = new Date(now).toISOString();
  return {
    version: DATA_VERSION,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt.length <= 64 ? raw.createdAt : fallback,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt.length <= 64 ? raw.updatedAt : fallback,
    isDemo: raw.isDemo === true,
    lastExportAt: typeof raw.lastExportAt === 'string' && raw.lastExportAt.length <= 64 ? raw.lastExportAt : null,
    budgets,
    transactions,
  };
}

export function buildBackup(state, now = new Date()) {
  return {
    app: APP_NAME,
    exportVersion: DATA_VERSION,
    exportedAt: now.toISOString(),
    notice: 'Backup contains your complete local ledger. Store it privately.',
    data: state,
  };
}

export function parseImport(text, now = new Date()) {
  let payload;
  try {
    payload = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('无法解析这个 JSON 文件，请确认它是一份有效的账簿备份。');
  }
  if (!isPlainObject(payload)) throw new Error('备份文件的结构不正确。');
  if (payload.app && payload.app !== APP_NAME && !LEGACY_APP_NAMES.includes(payload.app)) {
    throw new Error('这不是日常账本的备份文件。');
  }
  const raw = (payload.app === APP_NAME || LEGACY_APP_NAMES.includes(payload.app)) && 'data' in payload ? payload.data : payload;
  return normalizeState(raw, now);
}

function csvCell(value) {
  let text = String(value ?? '');
  // Formula-injection guard for spreadsheet applications.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCSV(state) {
  const header = ['日期', '类型', '分类', '金额(CNY)', '备注', '支付方式'];
  const rows = [...state.transactions]
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((tx) => {
      const category = getCategory(tx.type, tx.category);
      return [
        tx.date,
        tx.type === 'income' ? '收入' : '支出',
        category?.label || tx.category,
        (tx.amountCents / 100).toFixed(2),
        tx.note || '',
        paymentLabel(tx.payment),
      ].map(csvCell).join(',');
    });
  return [header.map(csvCell).join(','), ...rows].join('\r\n');
}
