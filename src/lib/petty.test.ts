import { describe, expect, it } from 'vitest';
import { emptyData } from './defaults';
import { accountBalances, accountRegisters, monthReport } from './ledger';
import { defaultReplenishDate, PETTY_CATEGORY, pettyLedger, pettyOfMonth, pettyTotal, replenishmentOf, replenishReportMonths, spentDateOf, upsertReplenishment } from './petty';
import { monthSheet } from './statement';

describe('petty cash', () => {
  it('keeps petty cash items out of the income statement and replenishes the monthly total as one expense', () => {
    const d = emptyData();
    d.pettyCash = [
      { id: '1', date: '2026-10-03', item: '文具', amount: 350, payee: '書局', note: '' },
      { id: '2', date: '2026-10-18', item: '郵資', amount: 125, payee: '郵局', note: '' },
      { id: '3', date: '2026-11-02', item: '茶水', amount: 500, payee: '', note: '' },
    ];
    expect(pettyTotal(d.pettyCash, '2026-10')).toBe(475);
    expect(monthReport(d, '2026-10').expense).toEqual([]);

    d.entries = upsertReplenishment(d.entries, '2026-10', { date: '2026-10-31', accountId: 'acc_main', amount: 475, voucherNo: '115-0001' });
    expect(d.entries).toHaveLength(1);
    expect(d.entries[0]).toMatchObject({ date: '2026-10-31', category: PETTY_CATEGORY, amount: 475, pettyMonth: '2026-10', accountId: 'acc_main' });
    expect(monthReport(d, '2026-10').expense).toEqual([{ category: PETTY_CATEGORY, amount: 475 }]);

    // 補登零用金後更新撥補：同一筆，金額變動
    d.pettyCash.push({ id: '4', date: '2026-10-30', item: '雜支', amount: 25, payee: '', note: '' });
    d.entries = upsertReplenishment(d.entries, '2026-10', { date: '2026-10-31', accountId: 'acc_main', amount: pettyTotal(d.pettyCash, '2026-10'), voucherNo: 'x' });
    expect(d.entries).toHaveLength(1);
    expect(replenishmentOf(d.entries, '2026-10')).toMatchObject({ amount: 500, voucherNo: '115-0001' });
  });

  it('carries the petty cash balance from its opening balance and returns it to the fixed fund on replenishment', () => {
    const make = (openingBalance: number) => {
      const d = emptyData();
      d.settings.pettyCashFund = 10000;
      d.settings.accounts = [
        { id: 'acc_main', name: '管理費帳戶', accountNo: '', kind: 'bank', fund: '管理費', openingBalance: 50000, openingDate: '2026-10-01' },
        { id: 'acc_cash', name: '零用金', accountNo: '', kind: 'cash', fund: '管理費', openingBalance, openingDate: '2026-11-04' },
      ];
      d.entries = upsertReplenishment([], '2026-11', { date: '2026-12-09', accountId: 'acc_main', amount: 8814, voucherNo: '115-0001' });
      d.entries = upsertReplenishment(d.entries, '2026-12', { date: '2027-01-05', accountId: 'acc_main', amount: 9361, voucherNo: '116-0001' });
      return d;
    };
    const months: [string, string][] = [['2026-11-30', '2026-10-31'], ['2026-12-31', '2026-11-30'], ['2027-01-31', '2026-12-31']];
    const cash = (d: ReturnType<typeof make>) => months.map(([end, from]) => {
      const b = accountBalances(d, end, from)[1];
      return [b.opening, b.inflow, b.outflow, b.closing];
    });
    // 啟用時只剩 1,186：第一次撥補補回定額，之後的花費在撥補時列為支出，期末都接到下個月期初
    const d = make(1186);
    expect(cash(d)).toEqual([[1186, 0, 0, 1186], [1186, 8814, 0, 10000], [10000, 9361, 9361, 10000]]);
    // 帳戶明細和結存表一致
    expect(['2026-11', '2026-12', '2027-01'].map((m) => {
      const r = accountRegisters(d, m)[1];
      return [r.opening, r.inflow, r.outflow, r.closing];
    })).toEqual(cash(d));
    expect(cash(make(10000))).toEqual([[10000, 0, 0, 10000], [10000, 8814, 8814, 10000], [10000, 9361, 9361, 10000]]);
    // 手動輸入的支出（不是零用金頁產生）不算撥補
    d.entries = d.entries.map(({ pettyMonth: _, ...e }) => e);
    expect(cash(d)[1]).toEqual([1186, 0, 0, 1186]);
  });

  it('lists the replenishment on the next month report by default and can move it back to the same month', () => {
    expect(replenishReportMonths('2026-11')).toEqual(['2026-12', '2026-11']);
    expect(replenishReportMonths('2026-12')).toEqual(['2027-01', '2026-12']);
    expect(defaultReplenishDate('2026-11', '2026-12', '2026-11-14')).toBe('2026-12-01');
    expect(defaultReplenishDate('2026-11', '2026-12', '2026-12-05')).toBe('2026-12-05');
    expect(defaultReplenishDate('2026-11', '2026-11', '2026-12-05')).toBe('2026-11-30');

    const d = emptyData();
    d.pettyCash = [
      { id: '1', date: '2026-11-03', item: '文具', amount: 350, payee: '', note: '' },
      { id: '2', date: '2026-11-20', item: '郵資', amount: 125, payee: '', note: '' },
    ];
    const total = pettyTotal(d.pettyCash, '2026-11');
    d.entries = upsertReplenishment(d.entries, '2026-11', { date: '2026-12-01', accountId: 'acc_main', amount: total, voucherNo: '115-0001' });
    expect(monthReport(d, '2026-11').expense).toEqual([]);
    expect(monthReport(d, '2026-12').expense).toEqual([{ category: PETTY_CATEGORY, amount: 475 }]);
    expect(monthSheet(d, '2026-11').expense).toEqual([]);
    expect(monthSheet(d, '2026-12').expense.map((l) => [l.subject, l.item, l.amount])).toEqual([[PETTY_CATEGORY, '2026-11 零用金使用總額', 475]]);

    d.entries = upsertReplenishment(d.entries, '2026-11', { date: '2026-11-30', accountId: 'acc_main', amount: total, voucherNo: '115-0002' });
    expect(d.entries).toHaveLength(1);
    expect(d.entries[0]).toMatchObject({ date: '2026-11-30', pettyMonth: '2026-11', voucherNo: '115-0001' });
    expect(monthReport(d, '2026-11').expense).toEqual([{ category: PETTY_CATEGORY, amount: 475 }]);
    expect(monthReport(d, '2026-12').expense).toEqual([]);
  });

  it('takes a voucher number of the new year when the replenishment moves into another year', () => {
    let entries = upsertReplenishment([], '2026-12', { date: '2026-12-31', accountId: 'acc_main', amount: 100, voucherNo: '115-0009' });
    entries = upsertReplenishment(entries, '2026-12', { date: '2027-01-04', accountId: 'acc_main', amount: 100, voucherNo: '116-0001' });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ date: '2027-01-04', pettyMonth: '2026-12', voucherNo: '116-0001' });
    entries = upsertReplenishment(entries, '2026-12', { date: '2027-01-06', accountId: 'acc_main', amount: 120, voucherNo: '116-0002' });
    expect(entries[0]).toMatchObject({ date: '2027-01-06', amount: 120, voucherNo: '116-0001' });
  });
});

describe('petty cash balance', () => {
  it('starts from the fund, deducts each expense, adds back replenishments and carries over months', async () => {
    const { pettyLedger } = await import('./petty');
    const petty = [
      { id: '1', date: '2026-10-03', item: '文具', amount: 350, payee: '', note: '' },
      { id: '2', date: '2026-10-18', item: '郵資', amount: 125, payee: '', note: '' },
      { id: '3', date: '2026-11-02', item: '茶水', amount: 500, payee: '', note: '' },
    ];
    let entries = upsertReplenishment([], '2026-10', { date: '2026-11-05', accountId: 'acc_main', amount: 475, voucherNo: 'v1' });
    const oct = pettyLedger(petty, entries, 10000, '2026-10');
    expect([oct.opening, ...oct.lines.map((l) => l.balance), oct.closing]).toEqual([10000, 9650, 9525, 9525]);
    const nov = pettyLedger(petty, entries, 10000, '2026-11');
    expect(nov.opening).toBe(9525);
    expect(nov.lines.map((l) => [l.date, l.kind, l.out, l.in, l.balance])).toEqual([
      ['2026-11-02', 'expense', 500, 0, 9025],
      ['2026-11-05', 'replenish', 0, 475, 9500],
    ]);
    entries = upsertReplenishment(entries, '2026-10', { date: '2026-10-31', accountId: 'acc_main', amount: 475, voucherNo: 'v1' });
    expect(pettyLedger(petty, entries, 10000, '2026-10').closing).toBe(10000);
  });
});

describe('petty cash dates', () => {
  it('lists petty cash by the entry date and keeps the spending date apart', () => {
    const entries = [
      { id: '1', date: '2026-11-03', spentDate: '2026-11-01', item: '郵資', amount: 125, payee: '', note: '' },
      { id: '2', date: '2026-11-03', spentDate: '2026-10-28', item: '文具', amount: 350, payee: '', note: '' },
      { id: '3', date: '2026-10-30', item: '茶水', amount: 500, payee: '', note: '' },
    ];
    expect(pettyOfMonth(entries, '2026-10').map((e) => e.id)).toEqual(['3']);
    expect(pettyOfMonth(entries, '2026-11').map((e) => [e.id, spentDateOf(e)])).toEqual([['2', '2026-10-28'], ['1', '2026-11-01']]);
    expect(pettyTotal(entries, '2026-11')).toBe(475);
    expect(spentDateOf(entries[2])).toBe('2026-10-30');
    const nov = pettyLedger(entries, [], 10000, '2026-11');
    expect([nov.opening, ...nov.lines.map((l) => l.expense!.id), nov.closing]).toEqual([9500, '2', '1', 9025]);
  });
});
