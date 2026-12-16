import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.js';

const NOW = new Date('2026-12-16T12:00:00+08:00');

test('money formatting is exact and handles signs', () => {
  assert.equal(core.formatMoney(0), '¥0.00');
  assert.equal(core.formatMoney(123456), '¥1,234.56');
  assert.equal(core.formatMoney(123456, { signed: true }), '+¥1,234.56');
  assert.equal(core.formatMoney(-1234, { signed: true }), '−¥12.34');
  assert.equal(core.formatMoneyCompact(648130), '¥6.5k');
  assert.equal(core.formatMoneyCompact(12000000), '¥12万');
  assert.equal(core.formatPercent(72.0144), '72.0%');
  assert.equal(core.formatPercent(null), '—');
});

test('amount parsing accepts human input and rejects invalid values', () => {
  assert.equal(core.parseAmountToCents('12.3'), 1230);
  assert.equal(core.parseAmountToCents('¥ 1,234.50'), 123450);
  assert.equal(core.parseAmountToCents('.5'), 50);
  assert.equal(core.parseAmountToCents('0.01'), 1);
  for (const bad of ['', '0', '0.00', '-1', '1.234', '12abc', '1e5', null, '10000000000']) {
    assert.equal(core.parseAmountToCents(bad), null, `should reject ${String(bad)}`);
  }
});

test('date helpers use calendar months and local ISO dates', () => {
  assert.equal(core.currentMonth(NOW), '2026-12');
  assert.equal(core.todayISO(NOW), '2026-12-16');
  assert.equal(core.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(core.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(core.monthDays('2024-02'), 29);
  assert.equal(core.monthDays('2026-02'), 28);
  assert.equal(core.weekdayCN('2026-12-16'), '周三');
  assert.equal(core.isDateISO('2026-02-29'), false);
  assert.equal(core.isDateISO('2024-02-29'), true);
  assert.equal(core.isMonthKey('2026-13'), false);
});

test('elapsed days and time progress behave for past, current and future months', () => {
  assert.equal(core.elapsedDaysInMonth('2026-11', NOW), 30);
  assert.equal(core.elapsedDaysInMonth('2026-12', NOW), 16);
  assert.equal(core.elapsedDaysInMonth('2027-01', NOW), 0);
});

test('fresh empty ledger starts with zero budgets and no transactions', () => {
  const empty = core.createEmptyState(NOW);
  assert.equal(empty.isDemo, false);
  assert.equal(empty.transactions.length, 0);
  assert.equal(core.totalBudgetCents(empty), 0);
  const summary = core.summarizeMonth(empty, '2026-12', NOW);
  assert.equal(summary.expenseCents, 0);
  assert.equal(summary.usagePct, null);
  assert.equal(summary.transactionCount, 0);
});

test('demo ledger for December 2026 has the designed totals', () => {
  const demo = core.createDemoState(NOW);
  const summary = core.summarizeMonth(demo, '2026-12', NOW);
  assert.equal(summary.expenseCents, 648130);
  assert.equal(summary.incomeCents, 1400000);
  assert.equal(summary.netCents, 751870);
  assert.equal(summary.budgetCents, 900000);
  assert.equal(summary.transactionCount, 43);
  assert.equal(summary.elapsedDays, 16);
  assert.equal(summary.daysInMonth, 31);
  assert.ok(Math.abs(summary.usagePct - 72.0144) < 0.001);
  assert.ok(Math.abs(summary.timePct - (16 / 31) * 100) < 0.001);
  assert.ok(Math.abs(summary.expenseDeltaPct - (-7.476)) < 0.01);
  assert.equal(summary.warningCount, 2);
  assert.equal(summary.overCount, 1);
  assert.equal(summary.averageDailyCents, Math.round(648130 / 16));
});

test('demo previous month totals, budgets and statuses are consistent', () => {
  const demo = core.createDemoState(NOW);
  const prev = core.summarizeMonth(demo, '2026-11', NOW);
  assert.equal(prev.expenseCents, 700500);
  assert.equal(prev.incomeCents, 1280000);
  assert.equal(prev.transactionCount, 46);
  assert.equal(prev.elapsedDays, 30);
  const statuses = core.budgetStatuses(demo, '2026-12');
  const byId = Object.fromEntries(statuses.map((status) => [status.id, status]));
  assert.equal(byId.housing.status, 'warn');
  assert.equal(byId.fun.status, 'over');
  assert.equal(byId.food.status, 'ok');
  assert.equal(byId.health.status, 'ok');
  assert.equal(byId.housing.spentCents, 338000);
  assert.equal(byId.fun.remainingCents, -3800);
  assert.equal(statuses.reduce((sum, row) => sum + row.spentCents, 0), 648130);
  assert.equal(statuses.reduce((sum, row) => sum + row.budgetCents, 0), 900000);
});

test('category breakdown, day buckets and collapsed slices add up', () => {
  const demo = core.createDemoState(NOW);
  const rows = core.categoryBreakdown(demo, '2026-12');
  assert.equal(rows[0].id, 'housing');
  assert.equal(rows[0].cents, 338000);
  assert.equal(rows.length, 8);
  assert.equal(rows.reduce((sum, row) => sum + row.cents, 0), 648130);
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.pct, 0) - 100) < 0.01);
  const collapsed = core.collapseBreakdown(rows, 4);
  assert.equal(collapsed.length, 5);
  assert.equal(collapsed.at(-1).isRest, true);
  assert.equal(collapsed.reduce((sum, row) => sum + row.cents, 0), 648130);
  const buckets = core.expenseByDay(demo, '2026-12');
  assert.equal(buckets.length, 31);
  assert.equal(buckets.reduce((sum, cents) => sum + cents, 0), 648130);
  assert.equal(buckets[0], 1800);
  assert.equal(buckets[1], 336850);
  assert.equal(buckets[30], 0);
});

test('demo seed handles early-month dates and month-end clamping without changing totals', () => {
  const firstDay = new Date('2026-12-01T09:00:00+08:00');
  const demo = core.createDemoState(firstDay);
  const summary = core.summarizeMonth(demo, '2026-12', firstDay);
  assert.equal(summary.expenseCents, 648130);
  assert.equal(summary.elapsedDays, 1);
  assert.equal(core.expenseByDay(demo, '2026-12').filter(Boolean).length, 1);
  assert.equal(summary.timePct, (1 / 31) * 100);
  assert.ok(demo.transactions.every((tx) => core.isDateISO(tx.date)));
  const feb = new Date('2027-03-15T09:00:00+08:00');
  const seeded = core.createDemoState(feb);
  assert.ok(seeded.transactions.every((tx) => core.isDateISO(tx.date)));
});

test('normalization rejects malformed states and repairs harmless details', () => {
  const demo = core.createDemoState(NOW);
  const copy = structuredClone(demo);
  copy.transactions[0].note = 'x'.repeat(120);
  copy.transactions[0].payment = 'crypto';
  copy.transactions.push(structuredClone(copy.transactions[0]));
  const normalized = core.normalizeState(copy, NOW);
  assert.equal(normalized.transactions[0].note.length, 80);
  assert.equal(normalized.transactions[0].payment, 'other');
  assert.notEqual(normalized.transactions[0].id, normalized.transactions.at(-1).id);
  assert.equal(normalized.transactions.length, demo.transactions.length + 1);

  for (const bad of [
    { ...structuredClone(demo), version: 2 },
    (() => { const x = structuredClone(demo); x.transactions[0].amountCents = -1; return x; })(),
    (() => { const x = structuredClone(demo); x.transactions[0].date = '2026-02-30'; return x; })(),
    (() => { const x = structuredClone(demo); x.transactions[0].category = 'salary'; return x; })(),
    (() => { const x = structuredClone(demo); x.budgets = { food: 1.5 }; return x; })(),
  ]) {
    assert.throws(() => core.normalizeState(bad, NOW), /流水|预算|版本|日期|格式/);
  }
});

test('backup export and import round-trip full data and reject wrong files', () => {
  const demo = core.createDemoState(NOW);
  const payload = core.buildBackup(demo, NOW);
  const restored = core.parseImport(JSON.stringify(payload), NOW);
  assert.deepEqual(restored, demo);
  const legacy = core.parseImport(JSON.stringify({ ...payload, app: 'DeepBlue Ledger' }), NOW);
  assert.deepEqual(legacy, demo);
  assert.equal(core.parseImport(JSON.stringify(demo), NOW).transactions.length, demo.transactions.length);
  assert.throws(() => core.parseImport('{not json', NOW), /JSON/);
  assert.throws(() => core.parseImport(JSON.stringify({ app: 'Other App', data: demo }), NOW), /不是日常账本/);
  assert.throws(() => core.parseImport(JSON.stringify({ app: core.APP_NAME, data: { version: 99 } }), NOW), /版本/);
});

test('CSV export escapes cells, protects formulas and contains all expenses', () => {
  const demo = core.createDemoState(NOW);
  demo.transactions[0].note = '=SUM(A1:A2)';
  demo.transactions[1].note = '带有 "引号", 和逗号';
  const csv = core.toCSV(demo);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, demo.transactions.length + 1);
  assert.equal(lines[0], '"日期","类型","分类","金额(CNY)","备注","支付方式"');
  assert.match(csv, /"'=SUM\(A1:A2\)"/);
  assert.match(csv, /"带有 ""引号"", 和逗号"/);
  assert.ok(csv.includes('2026-12-16'));
  assert.ok(csv.includes('"12800.00"'));
  assert.ok(csv.includes('"1200.00"'));
});
