import { describe, expect, it } from 'vitest';
import { advancesFromAllocations, allocateAll, findAmountMismatches, prepaidLedger, prepaidTotals } from './allocation';
import { applyBaselineUpdates, applyCycleUpdates, applyPaymentKinds, earlierStartMonth, isArrearsName, needsPaymentKind, paymentKindOf, resolveBillItem, itemMonthSpan, SpanDecision, ARREARS_ITEM, BILL_ARREARS, BILL_ASIS, BILL_DEPOSIT, BILL_FINE, BILL_PREPAID, billItemName, DiffDecision, planBillImport, suggestBillItem } from './bills';
import { emptyData } from './defaults';
import { applyDueChanges, diffDues, DueRow } from './dues';
import { setUnitItemBaseline, unitBaselines } from './fees';
import { AppData, Due, Payment } from './types';

const due = (unitNo: string, month: string, amount: number, item = '管理費'): Due => ({ id: `d-${unitNo}-${month}-${item}`, unitNo, month, item, amount, source: 'import', note: '', updatedAt: '', kind: 'fee', billAmount: amount });
const pay = (id: string, unitNo: string, paidDate: string, amount: number, billPeriod = ''): Payment => ({
  id, batchId: 'b', unitNo, payerName: '', billPeriod, item: '管理費', paidDate, channel: 'ATM',
  amount, fee: 0, reportDepositDate: '', depositDate: paidDate, depositConfirmed: false, txnNo: '', status: '', note: '', voided: false,
});
const bill = (unitNo: string, amount: number, item = '11月管理費', month = '2026-11'): DueRow => ({ unitNo, owner: '', month, item, amount });

/** 管理費基準 2000；A 戶 10 月沒繳、B 戶 10 月已繳；汽車位清潔費方案 500。 */
function setup(): AppData {
  const d = emptyData();
  d.settings.feePlans = [{ id: 'car', name: '汽車位清潔費', amount: 500 }];
  d.settings.units = [
    { id: 'a', unitNo: 'A', owner: '', monthlyFee: 2000, note: '' },
    { id: 'b', unitNo: 'B', owner: '', monthlyFee: 2000, note: '', extras: [{ planId: 'car', qty: 1 }] },
  ];
  d.dues = [due('A', '2026-10', 2000), due('B', '2026-10', 2000)];
  d.payments = [pay('p1', 'B', '2026-10-05', 2000, '115/10')];
  return d;
}

function importBills(d: AppData, rows: DueRow[], decisions?: Map<string, DiffDecision>, rebase = false, spanDecisions?: Map<string, SpanDecision>) {
  const plan = planBillImport(d, rows, { decisions, rebase, spanDecisions });
  const changes = diffDues(d.dues, plan.rows, plan.billed);
  return { plan, changes, dues: applyDueChanges(d.dues, changes) };
}

describe('bill item mapping', () => {
  it('strips the month prefix and suggests a target', () => {
    expect(billItemName('11月坪數費')).toBe('坪數費');
    expect(billItemName('10月未繳管理費')).toBe('未繳管理費');
    expect(suggestBillItem('未繳管理費', ['管理費'])).toBe(BILL_ARREARS);
    expect(suggestBillItem('年繳沖銷', ['管理費'])).toBe(BILL_PREPAID);
    expect(suggestBillItem('委員減免', ['管理費'])).toBe(BILL_ASIS);
    expect(suggestBillItem('預繳扣抵', ['管理費'])).toBe(BILL_PREPAID);
    expect(suggestBillItem('腳踏車清潔費', ['管理費', '腳踏車位清潔費'])).toBe('腳踏車位清潔費');
    expect(suggestBillItem('坪數費', ['管理費'])).toBe('');
  });

  it('refuses to import until every bill item is mapped to the baseline', () => {
    const d = setup();
    const rows = [bill('B', 2000, '11月坪數費'), bill('B', 500, '11月汽車位清潔費'), bill('B', 100, '11月機車位清潔費')];
    expect(planBillImport(d, rows)).toMatchObject({ unmapped: ['坪數費', '機車位清潔費'], rows: [] });
    d.settings.billItemMap = { 坪數費: '管理費' };
    d.settings.feePlans.push({ id: 'moto', name: '機車位清潔費', amount: 100 });
    expect(planBillImport(d, rows).unmapped).toEqual([]);
  });
});

describe('splitting 智生活 bills against the baseline', () => {
  it('keeps arrears lines out of the dues and does not count them twice', () => {
    const d = setup();
    d.settings.billItemMap = { 未繳管理費: BILL_ARREARS };
    const { plan, dues } = importBills(d, [bill('A', 2000), bill('A', 2000, '10月未繳管理費')]);
    expect(plan.diffs).toEqual([]);
    expect(plan.splits[0]).toMatchObject({ base: 2000, carried: 2000, arrears: 2000, prior: 0, flags: [] });
    const nov = dues.filter((x) => x.unitNo === 'A' && x.month === '2026-11');
    expect(nov.map((x) => [x.item, x.amount, x.billAmount, x.kind])).toEqual([[ARREARS_ITEM, 0, 2000, 'arrears'], ['管理費', 2000, 2000, 'fee']]);
    d.dues = dues;
    const acc = allocateAll(d).byKey.get('A')!;
    expect(acc.dueByMonth.get('2026-10')! + acc.dueByMonth.get('2026-11')!).toBe(4000);
    // 繳清整張帳單不跳多繳確認；兩個月都銷清
    d.payments.push(pay('p2', 'A', '2026-11-10', 4000, '115/11'));
    expect(findAmountMismatches(d, new Set(['p2']))).toEqual([]);
    const paid = allocateAll(d).byKey.get('A')!;
    expect([paid.paidByMonth.get('2026-10'), paid.paidByMonth.get('2026-11')]).toEqual([2000, 2000]);
  });

  it('treats a renamed main plan (坪數費) and 管理費 as the same main fee', () => {
    const d = setup();
    d.settings.feePlans.push({ id: 'area', name: '坪數費', amount: 100, basis: 'area' });
    d.settings.units[0] = { ...d.settings.units[0], planId: 'area', area: 20, monthlyFee: 2000 };
    const { plan, dues } = importBills(d, [bill('A', 2000, '11月坪數費')]);
    expect(plan.diffs).toEqual([]);
    expect(dues.find((x) => x.unitNo === 'A' && x.month === '2026-11')).toMatchObject({ item: '坪數費', amount: 2000 });
    // 個別金額的戶別：帳單對應到主方案名稱也算主要費用
    d.settings.billItemMap = {};
    expect(importBills(d, [bill('B', 2000, '11月坪數費'), bill('B', 500, '11月汽車位清潔費')]).plan.diffs).toEqual([]);
  });

  it('records arrears the system does not know as 前期欠款', () => {
    const d = setup();
    d.settings.billItemMap = { 前期未繳: BILL_ARREARS };
    // 第一次匯入帳單，系統沒有 10 月的資料
    d.dues = [];
    d.payments = [];
    const { plan, dues } = importBills(d, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', 3000, '前期未繳')]);
    expect(plan.splits[0]).toMatchObject({ carried: 3000, arrears: 0, prior: 3000, flags: ['prior'] });
    expect(dues.find((x) => x.item === '前期欠款')).toMatchObject({ month: '2026-10', amount: 3000, fromBill: '2026-11' });
  });

  describe('bill still lists arrears that were paid last month', () => {
    const arrearsBill = (amount: number) => [bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', amount, '未繳管理費')];
    const start = () => {
      const d = setup();
      d.settings.billItemMap = { 未繳管理費: BILL_ARREARS };
      return d;
    };

    it('does not add 前期欠款, so paying the whole bill leaves a prepayment', () => {
      const d = start();
      const { plan, dues } = importBills(d, arrearsBill(2000));
      expect(plan.splits[0]).toMatchObject({ carried: 2000, arrears: 0, settled: 2000, settledDate: '2026-10-05', prior: 0, flags: ['settled'] });
      expect(dues.some((x) => x.item === '前期欠款')).toBe(false);
      d.dues = dues;
      d.payments.push(pay('p2', 'B', '2026-11-18', 4500, '115/11'));
      const acc = allocateAll(d).byKey.get('B')!;
      expect([acc.paidByMonth.get('2026-10'), acc.paidByMonth.get('2026-11'), acc.credit]).toEqual([2000, 2500, 2000]);
    });

    it('removes a 前期欠款 added by an earlier import when the bill is imported again', () => {
      const d = start();
      d.dues = importBills(d, arrearsBill(2000)).dues;
      d.dues.push({ ...due('B', '2026-10', 2000, '前期欠款'), kind: undefined, fromBill: '2026-11' });
      const again = importBills(d, arrearsBill(2000));
      expect(again.changes.filter((c) => c.status !== 'same').map((c) => [c.item, c.status])).toEqual([['前期欠款', 'removed']]);
    });

    it('only records the part that was not paid', () => {
      const { plan, dues } = importBills(start(), arrearsBill(3000));
      expect(plan.splits[0]).toMatchObject({ settled: 2000, prior: 1000, flags: ['settled', 'prior'] });
      expect(dues.find((x) => x.item === '前期欠款')).toMatchObject({ month: '2026-10', amount: 1000 });
    });

    it('keeps a smaller unrelated debt even though last month was paid', () => {
      expect(importBills(start(), arrearsBill(500)).plan.splits[0]).toMatchObject({ settled: 0, prior: 500, flags: ['prior'] });
    });

    it('still records arrears when the payment is older than last month', () => {
      const d = start();
      d.dues = [due('B', '2026-09', 2000)];
      d.payments = [pay('p1', 'B', '2026-09-05', 2000, '115/09')];
      expect(importBills(d, arrearsBill(2000)).plan.splits[0]).toMatchObject({ settled: 0, prior: 2000, flags: ['prior'] });
    });

    it('matches real system arrears as before', () => {
      const d = start();
      d.payments = [];
      expect(importBills(d, arrearsBill(2000)).plan.splits[0]).toMatchObject({ arrears: 2000, settled: 0, prior: 0, flags: [] });
    });
  });

  it('lists every household item that differs from the baseline and waits for a decision', () => {
    const d = setup();
    const rows = [bill('A', 2000), bill('B', 2000), bill('B', 600, '11月汽車位清潔費')];
    const first = importBills(d, rows);
    expect(first.plan.diffs.map((x) => [x.unitNo, x.item, x.base, x.bill])).toEqual([['B', '汽車位清潔費', 500, 600]]);
    // 不更新：基準不變，多出的 100 視為帳單內含逾期
    const keep = importBills(d, rows, new Map([[first.plan.diffs[0].key, 'keep']]));
    expect(keep.plan.splits[1]).toMatchObject({ base: 2500, carried: 100 });
    expect(keep.plan.baselineUpdates.size).toBe(0);
    // 更新基準：應繳照帳單，戶別基準改為 600
    const upd = importBills(d, rows, new Map([[first.plan.diffs[0].key, 'update']]));
    expect(upd.plan.splits[1]).toMatchObject({ base: 2600, carried: 0 });
    const units = applyBaselineUpdates(d.settings, upd.plan.baselineUpdates);
    expect(unitBaselines(units[1], d.settings.feePlans).get('汽車位清潔費')).toBe(600);
  });

  it('lists items missing from the bill and items the household has no baseline for', () => {
    const d = setup();
    const { plan } = importBills(d, [bill('A', 2000), bill('A', 500, '11月汽車位清潔費'), bill('B', 2000)]);
    expect(plan.diffs.map((x) => [x.unitNo, x.item, x.base, x.bill])).toEqual([['A', '汽車位清潔費', 0, 500], ['B', '汽車位清潔費', 500, 0]]);
  });

  it('keeps 沖銷／減免 items as they are, without comparing to the baseline', () => {
    const d = setup();
    d.settings.billItemMap = { 年繳沖銷: BILL_ASIS };
    const { plan, dues } = importBills(d, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', -2500, '年繳沖銷')]);
    expect(plan.diffs).toEqual([]);
    expect(dues.filter((x) => x.unitNo === 'B' && x.month === '2026-11').reduce((t, x) => t + x.amount, 0)).toBe(0);
  });

  it('pays 年繳沖銷 months from the annual payment already received; falls back to reducing the due', () => {
    const d = setup();
    d.settings.billItemMap = { 年繳沖銷: BILL_PREPAID };
    d.dues = [due('A', '2026-10', 2000)];
    d.payments = [pay('y', 'A', '2026-10-02', 24000, '115/10')];
    const { plan, dues } = importBills(d, [bill('A', 2000), bill('A', -2000, '年繳沖銷')]);
    expect(plan.splits[0]).toMatchObject({ prepaid: 2000, prepaidBefore: 0 });
    d.dues = dues;
    const acc = allocateAll(d).byKey.get('A')!;
    expect([acc.dueByMonth.get('2026-11'), acc.paidByMonth.get('2026-11'), acc.credit]).toEqual([2000, 2000, 20000]);
    expect(findAmountMismatches({ ...d, payments: [...d.payments, pay('z', 'A', '2026-11-05', 1, '115/11')] }, new Set(['z']))[0].expected).toBe(0);
    // 系統沒有預繳款：照帳單減少應繳
    const none = setup();
    none.settings.billItemMap = { 年繳沖銷: BILL_PREPAID };
    const r = importBills(none, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', -2500, '年繳沖銷')]);
    expect(r.plan.splits[0]).toMatchObject({ prepaid: 0, prepaidBefore: 2500 });
    expect(r.dues.filter((x) => x.unitNo === 'B' && x.month === '2026-11').reduce((t, x) => t + x.amount, 0)).toBe(0);
  });

  it('switches a reduced-due offset to the prepaid entered afterwards, without re-importing', () => {
    const d = setup();
    d.settings.billingStartMonth = '2026-11';
    d.settings.billItemMap = { 年繳沖銷: BILL_PREPAID };
    d.dues = [];
    d.payments = [];
    const r = importBills(d, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', -2500, '年繳沖銷'), bill('A', 2000), bill('A', -10, '年繳沖銷')]);
    d.dues = r.dues;
    expect(allocateAll(d).byKey.get('B')!.dueByMonth.get('2026-11')).toBe(0);
    // 事後補輸入期初預收款：應繳恢復原額，改由預收款沖銷
    d.settings.units[1].openingPrepaid = 5000;
    d.settings.units[0].openingPrepaid = 10;
    d.payments = [pay('a1', 'A', '2026-11-05', 1990)];
    const res = allocateAll(d);
    const b = res.byKey.get('B')!;
    expect([b.dueByMonth.get('2026-11'), b.paidByMonth.get('2026-11'), b.prepaidBeforeUsed.get('2026-11'), b.credit]).toEqual([2500, 2500, 2500, 2500]);
    const a = res.byKey.get('A')!;
    expect([a.dueByMonth.get('2026-11'), a.paidByMonth.get('2026-11'), a.credit]).toEqual([2000, 2000, 0]);
    // 只有當月才繳的款項不算預收款：沒有期初預收款時維持照帳單減少應繳
    d.settings.units[0].openingPrepaid = undefined;
    const c = allocateAll(d).byKey.get('A')!;
    expect([c.dueByMonth.get('2026-11'), c.paidByMonth.get('2026-11'), c.credit]).toEqual([1990, 1990, 0]);
  });

  it('pays 年繳沖銷 from the opening prepaid entered for households that prepaid before the system started', () => {
    const d = setup();
    d.settings.billingStartMonth = '2026-11';
    d.settings.billItemMap = { 年繳沖銷: BILL_PREPAID };
    d.dues = [];
    d.payments = [];
    d.settings.units[1].openingPrepaid = 2500 * 8;
    const { plan, dues } = importBills(d, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', -2500, '年繳沖銷')]);
    expect(plan.splits[0]).toMatchObject({ bill: 0, base: 2500, carried: 0, prior: 0, prepaid: 2500, prepaidBefore: 0 });
    d.dues = dues;
    const acc = allocateAll(d).byKey.get('B')!;
    expect([acc.dueByMonth.get('2026-11'), acc.paidByMonth.get('2026-11'), acc.credit]).toEqual([2500, 2500, 17500]);
    expect(advancesFromAllocations(allocateAll(d), d.payments, '2026-11')).toEqual({ prepaid: 17500, suspense: 0 });
  });

  it('takes 沖銷 out of the household’s prepaid even when an older month is still unpaid', () => {
    const d = setup();
    d.settings.billItemMap = { 年繳沖銷: BILL_PREPAID };
    // A 戶 10 月沒繳；10 月另外溢繳 6000（沒有期別）
    d.payments = [pay('x', 'A', '2026-10-20', 6000)];
    const before = allocateAll(d).byKey.get('A')!;
    expect([before.paidByMonth.get('2026-10'), before.credit]).toEqual([2000, 4000]);
    const { plan, dues } = importBills(d, [bill('A', 2000), bill('A', -2000, '年繳沖銷')]);
    expect(plan.splits[0]).toMatchObject({ prepaid: 2000, prepaidBalance: 6000, prepaidBefore: 0 });
    d.dues = dues;
    const acc = allocateAll(d).byKey.get('A')!;
    expect(acc.allocations.filter((a) => a.source === 'offset').map((a) => [a.month, a.amount])).toEqual([['2026-11', 2000]]);
    expect([acc.paidByMonth.get('2026-10'), acc.paidByMonth.get('2026-11'), acc.credit]).toEqual([2000, 2000, 2000]);
  });

  it('counts an overpayment as prepaid and uses it for next month’s bill like a 沖銷', () => {
    const d = setup();
    // B 戶 10 月已繳；10 月 25 日又多繳 3000（沒有欠繳）
    d.payments.push(pay('o', 'B', '2026-10-25', 3000, '115/10'));
    expect(advancesFromAllocations(allocateAll(d), d.payments, '2026-10')).toEqual({ prepaid: 3000, suspense: 0 });
    const { plan, dues } = importBills(d, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費')]);
    expect(plan.splits[0]).toMatchObject({ base: 2500, autoPrepaid: 2500, autoBalance: 3000 });
    d.dues = dues;
    const r = allocateAll(d);
    expect(r.byKey.get('B')!.paidByMonth.get('2026-11')).toBe(2500);
    expect(advancesFromAllocations(r, d.payments, '2026-11')).toEqual({ prepaid: 500, suspense: 0 });
    const { rows, uses } = prepaidLedger(r, '2026-11');
    expect(rows.find((x) => x.unitNo === 'B')).toMatchObject({ opening: 3000, added: 0, used: 2500, closing: 500 });
    expect(uses.map((u) => [u.unitNo, u.payment.id, u.amount])).toEqual([['B', 'o', 2500]]);
    const totals = prepaidTotals(rows);
    expect(totals.closing).toBe(advancesFromAllocations(r, d.payments, '2026-11').prepaid);
    expect(totals.opening - totals.used + totals.added).toBe(totals.closing);
  });

  it('sums the prepaid movement for the monthly report: 月初預收款－本月沖銷＋本期新增預收＝目前預收金額', () => {
    const rows = [
      { unitNo: 'A', owner: '', opening: 3000, added: 0, used: 2500, closing: 500 },
      { unitNo: 'B', owner: '', opening: 0, added: 1200, used: 0, closing: 1200 },
      { unitNo: 'C', owner: '', opening: 800, added: 0, used: 800, closing: 0 },
    ];
    expect(prepaidTotals(rows)).toEqual({ opening: 3800, used: 3300, added: 1200, closing: 1700, households: 2 });
  });

  it('keeps a payment as 暫收 while the bill for its period is not imported yet', () => {
    const d = setup();
    d.payments.push(pay('n', 'B', '2026-10-28', 2500, '115/11'));
    expect(advancesFromAllocations(allocateAll(d), d.payments, '2026-10')).toEqual({ prepaid: 0, suspense: 2500 });
    const { plan } = importBills(d, [bill('B', 2000), bill('B', 500, '11月汽車位清潔費')]);
    expect(plan.splits[0].autoPrepaid).toBe(0);
  });

  it('never treats a bill that 沖銷 brings to 0 as arrears, even without a baseline', () => {
    const d = setup();
    d.settings.billItemMap = { 年繳沖銷: BILL_PREPAID };
    d.settings.units[0].monthlyFee = 0;
    d.dues = [];
    d.payments = [];
    const rows = [bill('A', 2676), bill('A', -2676, '年繳沖銷')];
    const keep = new Map<string, DiffDecision>([['A|2026-11|管理費', 'keep']]);
    const { plan, dues } = importBills(d, rows, keep);
    expect(plan.splits[0]).toMatchObject({ bill: 0, carried: 0, prior: 0, flags: ['unset'] });
    expect(dues.filter((x) => x.unitNo === 'A').reduce((t, x) => t + x.amount, 0)).toBe(0);
    expect(dues.some((x) => x.item === '前期欠款')).toBe(false);
  });

  it('spots a bill that covers several months for a monthly household and splits it when chosen', () => {
    const d = setup();
    d.dues = [];
    d.payments = [];
    const rows = [bill('A', 24000, '1~12月管理費', '2026-01')];
    const pending = planBillImport(d, rows);
    expect(pending.spans.map((x) => [x.unitNo, x.months, x.reason, x.bill, x.monthly])).toEqual([['A', 12, 'name', 24000, 2000]]);
    expect([pending.rows.length, pending.diffs.length, pending.splits[0].flags]).toEqual([0, 0, ['span']]);
    const split = importBills(d, rows, undefined, false, new Map([['A|2026-01', 'split']]));
    expect(split.plan.diffs).toEqual([]);
    expect(new Set(split.dues.map((x) => x.month)).size).toBe(12);
    expect(split.plan.cycleUpdates.get('A')).toEqual({ cycle: 12, start: 1 });
    expect(applyCycleUpdates(d.settings.units, split.plan.cycleUpdates)[0]).toMatchObject({ cycle: 12, cycleStart: 1 });
    const single = planBillImport(d, rows, { spanDecisions: new Map([['A|2026-01', 'single']]) });
    expect(single.diffs.map((x) => [x.base, x.bill])).toEqual([[2000, 24000]]);
    // 沒寫月份區間，只看金額是基準的整數倍（汽車位清潔費一起算）
    const b = planBillImport(d, [bill('B', 6000, '11月管理費'), bill('B', 1500, '11月汽車位清潔費')]);
    expect(b.spans.map((x) => [x.months, x.reason])).toEqual([[3, 'amount']]);
  });

  it('does not build a baseline from the bill for a household whose baseline is not set', () => {
    const d = setup();
    d.settings.units[0].monthlyFee = 0;
    const { plan, dues } = importBills(d, [bill('A', 2676), bill('B', 2000), bill('B', 500, '11月汽車位清潔費')]);
    expect(plan.splits.find((x) => x.unitNo === 'A')!.flags).toEqual(['unset']);
    expect([plan.diffs.length, plan.baselineUpdates.size]).toEqual([0, 0]);
    expect(dues.some((x) => x.unitNo === 'A' && x.month === '2026-11')).toBe(false);
    expect(dues.filter((x) => x.unitNo === 'B' && x.month === '2026-11').reduce((t, x) => t + x.amount, 0)).toBe(2500);
  });

  it('strips year and month ranges from bill item names', () => {
    expect(['115年11月坪數費', '1-12月管理費', '115年1~12月管理費', '11月份機車位清潔費'].map(billItemName)).toEqual(['坪數費', '管理費', '管理費', '機車位清潔費']);
    expect(['1~12月管理費', '11-1月管理費', '管理費'].map(itemMonthSpan)).toEqual([12, 3, 0]);
  });

  it('keeps the baseline used when a month was imported; later rate changes only affect new months', () => {
    const d = setup();
    d.dues = importBills(d, [bill('A', 2000)]).dues;
    d.settings.units[0].monthlyFee = 2200;
    const again = importBills(d, [bill('A', 2000)]);
    expect(again.plan.diffs).toEqual([]);
    expect(again.changes.every((c) => c.status === 'same')).toBe(true);
    expect(importBills(d, [bill('A', 2200, '12月管理費', '2026-12')]).plan.diffs).toEqual([]);
    expect(importBills(d, [bill('A', 2000)], undefined, true).plan.diffs.map((x) => [x.base, x.bill])).toEqual([[2200, 2000]]);
  });

  it('spreads an annual bill over 12 months from a custom start month', () => {
    const d = setup();
    d.dues = [];
    d.payments = [];
    d.settings.units[0].cycle = 12;
    d.settings.units[0].cycleStart = 7;
    const { plan, dues } = importBills(d, [bill('A', 24000, '07月管理費', '2026-07')]);
    expect(plan.diffs).toEqual([]);
    const months = dues.filter((x) => x.unitNo === 'A').map((x) => x.month).sort();
    expect([months.length, months[0], months[11]]).toEqual([12, '2026-07', '2027-06']);
    d.dues = dues;
    d.payments = [pay('y1', 'A', '2026-07-05', 24000, '115/07')];
    expect(findAmountMismatches(d, new Set(['y1']))).toEqual([]);
    expect(allocateAll(d).byKey.get('A')!.paidByMonth.get('2027-06')).toBe(2000);
    expect(importBills(d, [bill('A', 2000)]).plan.splits[0].flags).toEqual(['offCycle']);
  });
});

describe('payments across a rate change', () => {
  it('asks which month to write off when the amount matches last month’s unpaid bill', () => {
    const d = setup();
    d.dues = [due('B', '2026-10', 2000), due('B', '2026-10', 500, '汽車位清潔費'), due('B', '2026-11', 2000), due('B', '2026-11', 600, '汽車位清潔費')];
    d.payments = [pay('late', 'B', '2026-11-03', 2500, '115/11')];
    expect(findAmountMismatches(d, new Set(['late'])).map((c) => [c.expected, c.prev])).toEqual([[2600, { month: '2026-10', bill: 2500 }]]);
    d.payments = [pay('ok', 'B', '2026-11-03', 2600, '115/11')];
    expect(findAmountMismatches(d, new Set(['ok']))).toEqual([]);
  });
});

describe('updating a household baseline from the bill', () => {
  it('changes 坪數 for area plans, 數量 for multiples, otherwise a custom amount', () => {
    const plans = [{ id: 'area', name: '管理費', amount: 100, basis: 'area' as const }, { id: 'car', name: '汽車位清潔費', amount: 500 }];
    const u = { id: 'x', unitNo: 'X', owner: '', monthlyFee: 2900, note: '', planId: 'area', area: 29, extras: [{ planId: 'car', qty: 1 }] };
    expect(setUnitItemBaseline(u, '管理費', 2933, plans)).toMatchObject({ planId: 'area', area: 29.33, monthlyFee: 2933 });
    expect(setUnitItemBaseline(u, '汽車位清潔費', 1000, plans).extras).toEqual([{ planId: 'car', qty: 2 }]);
    expect(setUnitItemBaseline(u, '汽車位清潔費', 650, plans).extras).toEqual([{ item: '汽車位清潔費', amount: 650, qty: 1 }]);
    expect(setUnitItemBaseline(u, '汽車位清潔費', 0, plans).extras).toEqual([]);
  });
});

describe('逾期類的帳單項目', () => {
  it('maps overdue items straight to 逾期 without asking, and never compares them with the baseline', () => {
    const d = setup();
    expect(['逾期汽車清潔費', '逾期', '未繳管理費', '前期未繳'].map(isArrearsName)).toEqual([true, true, true, true]);
    expect(isArrearsName('汽車位清潔費')).toBe(false);
    expect(resolveBillItem('逾期汽車清潔費', d.settings)).toBe(BILL_ARREARS);
    expect(suggestBillItem('逾期汽車清潔費', ['汽車位清潔費'])).toBe(BILL_ARREARS);
    // B 戶 10 月已繳、A 戶 10 月欠 2000：A 的帳單帶「10月逾期」2000，B 的帳單帶「逾期汽車清潔費」500
    const { plan } = importBills(d, [bill('A', 2000), bill('A', 2000, '10月逾期'), bill('B', 2000), bill('B', 500, '11月汽車位清潔費'), bill('B', 500, '逾期汽車清潔費')]);
    expect(plan.unmapped).toEqual([]);
    expect(plan.diffs).toEqual([]);
    expect(plan.splits.map((s) => [s.unitNo, s.base, s.carried, s.prior])).toEqual([['A', 2000, 2000, 0], ['B', 2500, 500, 500]]);
  });

  it('does not move the billing start month earlier because of 前期欠款 split from a bill', () => {
    const dues: Due[] = [
      { id: '1', unitNo: 'A', month: '2026-10', item: '前期欠款', amount: 2000, source: 'import', note: '', updatedAt: '', fromBill: '2026-11' },
      { id: '2', unitNo: 'A', month: '2026-11', item: '管理費', amount: 2000, source: 'import', note: '', updatedAt: '', kind: 'fee' },
    ];
    expect(earlierStartMonth('2026-11', ['2026-12'], dues)).toBe('');
    expect(earlierStartMonth('2026-11', ['2026-10'], dues)).toBe('2026-10');
    expect(earlierStartMonth('', ['2026-10'], dues)).toBe('');
  });
});

describe('payment kinds on the 智生活 payment report', () => {
  it('drops a year prefix such as 115年度 from item names', () => {
    expect(billItemName('115年度裝潢保證金')).toBe('裝潢保證金');
    expect(billItemName('115年10月管理費')).toBe('管理費');
    expect(billItemName('2026年度罰款')).toBe('罰款');
    expect(billItemName('管理費')).toBe('管理費');
  });

  it('guesses deposits and fines by name, prefers a saved mapping, and only asks for items that are not plainly 管理費', () => {
    expect(paymentKindOf('115年度裝潢保證金', {})).toBe('deposit');
    expect(paymentKindOf('違規停車罰款', {})).toBe('fine');
    expect(paymentKindOf('停車費', {})).toBe('fee');
    expect(paymentKindOf('裝潢保證金', { 裝潢保證金: '坪數費' })).toBe('fee');
    expect(needsPaymentKind('管理費', {})).toBe(false);
    expect(needsPaymentKind('115年度裝潢保證金', {})).toBe(true);
    expect(needsPaymentKind('停車費', {})).toBe(true);
  });

  it('remembers deposit and fine choices and drops them again when changed back to 管理費', () => {
    const map = applyPaymentKinds({ 年繳沖銷: BILL_PREPAID }, { 裝潢保證金: 'deposit', 罰款: 'fine', 停車費: 'fee' });
    expect(map).toEqual({ 年繳沖銷: BILL_PREPAID, 裝潢保證金: BILL_DEPOSIT, 罰款: BILL_FINE });
    expect(applyPaymentKinds(map, { 裝潢保證金: 'fee' })).toEqual({ 年繳沖銷: BILL_PREPAID, 罰款: BILL_FINE });
  });
});
