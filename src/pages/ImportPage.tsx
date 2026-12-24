import { useMemo, useState } from 'react';
import { FileDrop, Money, Section } from '../components/ui';
import { FIELD_LABELS, newId, REQUIRED_FIELDS } from '../lib/defaults';
import { monthOf, parsePeriods } from '../lib/dates';
import BillImport from '../components/BillImport';
import ImportReview, { ReviewDecision } from '../components/ImportReview';
import { Go, useNavArg } from '../components/nav';
import { allocateAll, AmountCheck, findAmountMismatches, normUnit } from '../lib/allocation';
import { applyPaymentKinds, billItemName, needsPaymentKind, PAYMENT_KIND_LABEL, PaymentKind, paymentKindOf } from '../lib/bills';
import { renovationSettings } from '../lib/renovation';
import { isDuesTemplate } from '../lib/dues';
import { unitBaseline } from '../lib/fees';
import { MergeResult, mergeRows, RowStatus } from '../lib/ledger';
import { extractRows, gridToTable, guessMapping, missingRequired, detectHeaderRow, sheetMeta } from '../lib/parser';
import { AppData, ColumnMapping, FieldKey } from '../lib/types';
import { readWorkbook, SheetGrid } from '../lib/xlsxio';
import { useStore } from '../store';

const ROW_STATUS: Record<RowStatus, string> = { added: '新增', skipped: '不新增', duplicate: '已匯入過', updated: '已匯入過（會更新）' };
const isNew = (st?: RowStatus) => st === 'added' || st === 'skipped';

export default function ImportPage({ go }: { go: Go }) {
  const { data, update, isClosed } = useStore();
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<SheetGrid[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [rowFilter, setRowFilter] = useState<'all' | 'new' | 'dup' | 'maybe'>('all');
  const [rowQ, setRowQ] = useState('');
  const navArg = useNavArg();
  const [tab, setTab] = useState<'deposit' | 'dues'>(navArg === 'dues' ? 'dues' : 'deposit');
  const [review, setReview] = useState<{ batchId: string; result: MergeResult; checks: AmountCheck[]; dryData: AppData } | null>(null);
  const [kindPicks, setKindPicks] = useState<Record<string, PaymentKind>>({});

  const sheet = sheets[sheetIdx];
  const table = useMemo(() => (sheet ? gridToTable(sheet.sheetName, sheet.grid, headerRow) : null), [sheet, headerRow]);

  // 放錯檔案：每月應繳報表在這裡會被當成一筆筆繳費，不預覽也不能匯入
  const wrongFile = useMemo(() => !!sheet && isDuesTemplate(sheet.grid), [sheet]);

  const preview = useMemo(() => {
    if (!table || wrongFile || missingRequired(mapping).length) return null;
    const meta = sheetMeta(sheet.grid, headerRow);
    const { rows, issues } = extractRows(table, mapping, data.settings.excludeStatusKeywords, { depositDate: meta.depositDate });
    const net = rows.reduce((s, r) => s + (r.depositAmount ?? r.amount - r.fee), 0);
    const digits = (x: string) => x.replace(/\D/g, '');
    const payoutAccount = meta.payoutAccount
      ? data.settings.accounts.find((a) => a.accountNo && digits(a.accountNo) === digits(meta.payoutAccount))
      : undefined;
    const closedRows = rows.filter((r) => isClosed(r.paidDate));
    const openRows = rows.filter((r) => !isClosed(r.paidDate));
    // 不是管理費的繳費項目（例如「115年度裝潢保證金」）：選擇類型，罰款、保證金不銷管理費，選過的記在帳單項目對應
    const savedMap = data.settings.billItemMap;
    const kindItems: { name: string; example: string; count: number; amount: number; kind: PaymentKind }[] = [];
    for (const r of openRows) {
      if (!needsPaymentKind(r.item, savedMap)) continue;
      const name = billItemName(r.item);
      let k = kindItems.find((x) => x.name === name);
      if (!k) kindItems.push((k = { name, example: r.item, count: 0, amount: 0, kind: kindPicks[name] ?? paymentKindOf(r.item, savedMap) }));
      k.count++;
      k.amount += r.amount;
    }
    const kinds = Object.fromEntries(kindItems.map((k) => [k.name, k.kind])) as Record<string, PaymentKind>;
    const settings = { ...data.settings, billItemMap: applyPaymentKinds(savedMap, kinds) };
    const base: AppData = { ...data, settings };
    const dry = mergeRows(data.payments, openRows, 'preview', skip);
    const mismatches = findAmountMismatches({ ...base, payments: dry.payments }, new Set(dry.payments.filter((p) => p.batchId === 'preview').map((p) => p.id))).length;
    // 可能重複：同戶、同期別已有相同金額的繳費（收據單號不同），而且加起來超過這期帳單；分幾筆繳、合計沒超過的不算
    const alloc = allocateAll(base);
    const billOf = (unitNo: string, period: string) => {
      const acc = alloc.byKey.get(normUnit(unitNo));
      const months = parsePeriods(period);
      if (!acc || !months.length) return 0;
      const bill = months.reduce((t, m) => t + (acc.billByMonth.get(m) ?? 0), 0);
      return bill || unitBaseline(acc.unit, data.settings.feePlans) * months.length;
    };
    const active = data.payments.filter((p) => !p.voided);
    const seen = new Set(active.map((p) => `${normUnit(p.unitNo)}|${p.billPeriod}|${p.amount}`));
    const sums = new Map<string, number>();
    for (const p of active) sums.set(`${normUnit(p.unitNo)}|${p.billPeriod}`, (sums.get(`${normUnit(p.unitNo)}|${p.billPeriod}`) ?? 0) + p.amount);
    const maybeDup = new Set<number>();
    for (const r of openRows) {
      const st = dry.status.get(r.rowNumber);
      if (st !== 'added' && st !== 'skipped') continue;
      if (kinds[billItemName(r.item)] && kinds[billItemName(r.item)] !== 'fee') continue;
      const group = `${normUnit(r.unitNo)}|${r.billPeriod}`;
      const k = `${group}|${r.amount}`;
      const total = (sums.get(group) ?? 0) + r.amount;
      const bill = billOf(r.unitNo, r.billPeriod);
      if (seen.has(k) && (!bill || total > bill)) maybeDup.add(r.rowNumber);
      seen.add(k);
      sums.set(group, total);
    }
    const months = Array.from(new Set(rows.map((r) => monthOf(r.paidDate)))).sort();
    // 繳的是系統開始記帳前的帳單（那些月份沒有應繳）：不銷帳，也不列預收或暫收
    const dryAlloc = allocateAll({ ...base, payments: dry.payments });
    const fresh = dry.payments.filter((p) => p.batchId === 'preview');
    const before = fresh.filter((p) => dryAlloc.byKey.get(normUnit(p.unitNo))?.beforeStart.has(p.id));
    const beforeStart = { count: before.length, amount: before.reduce((t, p) => t + p.amount, 0), month: dryAlloc.preStartBefore };
    // 期別的每月應繳還沒匯入：先列暫收款，等帳單匯入再銷
    const waiting = fresh.filter((p) => {
      const acc = dryAlloc.byKey.get(normUnit(p.unitNo));
      return !!acc && acc.pendingCredit.has(p.id) && !(dryAlloc.byPayment.get(p.id)?.length) && parsePeriods(p.billPeriod).length > 0;
    });
    const held = { count: waiting.length, amount: waiting.reduce((t, p) => t + p.amount, 0), months: Array.from(new Set(waiting.flatMap((p) => parsePeriods(p.billPeriod)))).sort() };
    const charge = (kind: PaymentKind) => {
      const list = fresh.filter((p) => kinds[billItemName(p.item)] === kind);
      return { count: list.length, amount: list.reduce((t, p) => t + p.amount, 0) };
    };
    return {
      rows,
      openRows,
      issues,
      closedRows,
      dry,
      months,
      total: rows.reduce((s, r) => s + r.amount, 0),
      net,
      mismatches,
      beforeStart,
      held,
      kindItems,
      kinds,
      settings,
      deposits: charge('deposit'),
      fines: charge('fine'),
      maybeDup,
      meta,
      payoutAccount,
      withDepositDate: rows.filter((r) => r.reportDepositDate).length,
    };
  }, [table, sheet, headerRow, mapping, data, isClosed, skip, kindPicks]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError('');
    setDone('');
    try {
      const wb = await readWorkbook(file);
      if (!wb.length) throw new Error('檔案中沒有工作表');
      const best = wb.reduce((bi, s, i) => (s.grid.length > wb[bi].grid.length ? i : bi), 0);
      const hr = detectHeaderRow(wb[best].grid);
      const t = gridToTable(wb[best].sheetName, wb[best].grid, hr);
      setFileName(file.name);
      setSkip(new Set());
      setKindPicks({});
      setRowFilter('all');
      setRowQ('');
      setSheets(wb);
      setSheetIdx(best);
      setHeaderRow(hr);
      setMapping(guessMapping(t.headers, data.settings.mapping));
    } catch (e) {
      setError(`讀取失敗：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function changeSheet(i: number) {
    const hr = detectHeaderRow(sheets[i].grid);
    setSheetIdx(i);
    setHeaderRow(hr);
    setMapping(guessMapping(gridToTable(sheets[i].sheetName, sheets[i].grid, hr).headers, data.settings.mapping));
  }

  function changeHeaderRow(n: number) {
    setHeaderRow(n);
    setMapping(guessMapping(gridToTable(sheet.sheetName, sheet.grid, n).headers, data.settings.mapping));
  }


  function doImport() {
    if (!preview || !table) return;
    const batchId = newId('b_');
    const result = mergeRows(data.payments, preview.openRows, batchId, skip);
    const newIds = new Set(result.payments.filter((p) => p.batchId === batchId).map((p) => p.id));
    const dryData = { ...data, settings: preview.settings, payments: result.payments };
    const checks = findAmountMismatches(dryData, newIds);
    if (checks.length) return setReview({ batchId, result, checks, dryData });
    commit(batchId, result, new Map());
  }

  function commit(batchId: string, result: MergeResult, decisions: Map<string, ReviewDecision>) {
    if (!preview || !table) return;
    const payments = result.payments.map((p) => {
      const d = decisions.get(p.id);
      if (!d) return p;
      return {
        ...p,
        ...(d.allocations ? { allocations: d.allocations } : {}),
        note: d.note ? [p.note, `匯入確認：${d.note}`].filter(Boolean).join('；') : p.note,
      };
    });
    const manual = Array.from(decisions.values()).filter((d) => d.allocations).length;
    const kindText = preview.kindItems.filter((k) => k.kind !== 'fee').map((k) => `${k.example}→${PAYMENT_KIND_LABEL[k.kind]}`).join('、');
    update(
      (d) => ({
        ...d,
        payments,
        settings: { ...d.settings, ...(remember ? { mapping } : {}), billItemMap: applyPaymentKinds(d.settings.billItemMap, preview.kinds) },
        batches: [
          ...d.batches,
          {
            id: batchId,
            fileName,
            sheetName: table.sheetName,
            importedAt: new Date().toISOString(),
            totalRows: table.rows.length,
            added: result.added,
            duplicates: result.duplicates,
            skipped: preview.issues.length + preview.closedRows.length + skip.size,
          },
        ],
      }),
      '匯入報表',
      `${fileName}：新增 ${result.added}、重複 ${result.duplicates}、更新 ${result.updated}${skip.size ? `、選擇不新增 ${skip.size}` : ''}${decisions.size ? `、金額確認 ${decisions.size}（手動銷帳 ${manual}）` : ''}${kindText ? `；類型 ${kindText}` : ''}`,
    );
    setDone(
      `匯入完成：新增 ${result.added} 筆，重複略過 ${result.duplicates} 筆，更新 ${result.updated} 筆（入帳日或金額有變動）` +
        (skip.size ? `，選擇不新增 ${skip.size} 筆` : '') +
        (decisions.size ? `；${decisions.size} 筆金額與當期應繳不同已確認（手動指定銷帳 ${manual} 筆）。` : '。'),
    );
    setReview(null);
    setSheets([]);
  }

  return (
    <>
      <div className="page-head">
        <h1>匯入智生活報表</h1>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'deposit'} className={tab === 'deposit' ? 'primary' : ''} onClick={() => setTab('deposit')}>入帳報表</button>
          <button role="tab" aria-selected={tab === 'dues'} className={tab === 'dues' ? 'primary' : ''} onClick={() => setTab('dues')}>每月應繳報表</button>
        </div>
      </div>
      {tab === 'dues' ? (
        <Section title="每月應繳報表（智生活管理費匯入範本）">
          <BillImport go={go} />
        </Section>
      ) : (
        <>
          <Section title="1. 選擇檔案">
            <p className="hint">
              請從智生活管理後台「管理費 → 入帳報表」下載繳費明細（Excel 或 CSV）。同一份檔案重複匯入不會重複計算；
              入帳日使用報表上方的「預計入帳日」（或明細的入帳日欄位）；沒有入帳日的款項視為尚未入帳（列入在途存款），之後重新匯入有入帳日的報表會自動更新。每月應繳（管理費匯入範本）請切換到「每月應繳報表」分頁匯入。
            </p>
            <FileDrop title="選擇智生活管理費入帳報表" hint="點這裡選擇檔案，或把檔案拖曳到這裡（.xlsx、.xls、.csv）" accept=".xlsx,.xls,.csv,.txt" onFile={onFile} />
            {error && <p className="err">{error}</p>}
            {wrongFile && (
              <div className="banner warn" role="alert">
                「{fileName}」是每月應繳報表（智生活帳單），不是入帳報表。在這裡匯入會把帳單當成住戶已繳費，所以已停止匯入。請切換到「每月應繳報表」分頁，再選一次這個檔案。
                <button className="primary" onClick={() => { setSheets([]); setTab('dues'); }}>切換到每月應繳報表</button>
              </div>
            )}
            {done && (
              <p className="ok">
                {done} <button className="link" onClick={() => go('month')}>查看月結／在途存款</button>
              </p>
            )}
          </Section>

          {table && (!wrongFile || sheets.length > 1) && (
            <Section title="2. 確認欄位對應">
              <div className="form-row">
                <label>
                  工作表
                  <select value={sheetIdx} onChange={(e) => changeSheet(Number(e.target.value))}>
                    {sheets.map((s, i) => (
                      <option key={s.sheetName} value={i}>{s.sheetName}（{s.grid.length} 列）</option>
                    ))}
                  </select>
                </label>
                <label>
                  標題在第幾列
                  <input type="number" min={1} value={headerRow + 1} onChange={(e) => changeHeaderRow(Math.max(0, Number(e.target.value) - 1))} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 記住這次的欄位對應
                </label>
              </div>
              <div className="mapping">
                {(Object.keys(FIELD_LABELS) as FieldKey[]).map((f) => (
                  <label key={f}>
                    <span>{FIELD_LABELS[f]}{REQUIRED_FIELDS.includes(f) && <em> *</em>}</span>
                    <select value={mapping[f] ?? ''} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value || undefined })}>
                      <option value="">（無）</option>
                      {table.headers.filter((h) => !/戶別\s*id/i.test(h)).map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {missingRequired(mapping).length > 0 && (
                <p className="err">請指定必填欄位：{missingRequired(mapping).map((f) => FIELD_LABELS[f]).join('、')}</p>
              )}
            </Section>
          )}

          {preview && (
            <Section
              title="3. 預覽與匯入"
              actions={
                <button className="primary" disabled={preview.dry.added === 0 && preview.dry.updated === 0} onClick={doImport}>
                  確認匯入 {preview.dry.added} 筆
                </button>
              }
            >
              <ul className="summary">
                <li>可匯入 {preview.rows.length} 筆，繳費合計 <Money value={preview.total} /> 元、入帳合計 <Money value={preview.net} /> 元，繳費月份：{preview.months.join('、')}</li>
                {preview.meta.depositDate && !mapping.depositDate && <li>報表預計入帳日 <strong>{preview.meta.depositDate}</strong>，本檔所有款項以此日入帳</li>}
                {preview.meta.payoutAmount !== null && (
                  <li className={Math.round(preview.meta.payoutAmount) === Math.round(preview.net) ? 'ok' : 'warn'}>
                    報表撥款金額 <Money value={preview.meta.payoutAmount} /> 元，{Math.round(preview.meta.payoutAmount) === Math.round(preview.net) ? '與明細入帳合計相符' : `與明細入帳合計差 ${(preview.meta.payoutAmount - preview.net).toLocaleString('zh-TW')} 元，請確認`}
                    {preview.meta.count !== null && preview.meta.count !== preview.rows.length + preview.issues.length ? `（報表筆數 ${preview.meta.count}，可匯入 ${preview.rows.length}）` : ''}
                  </li>
                )}
                {preview.meta.payoutAccount && (
                  <li className={preview.payoutAccount ? '' : 'warn'}>
                    撥款帳號 {preview.meta.payoutAccount}
                    {preview.payoutAccount ? ` → 帳戶「${preview.payoutAccount.name}」` : '：不在「基本設定 → 銀行帳戶」中，請確認管理費轉入帳戶的完整帳號'}
                  </li>
                )}
                <li>
                  新增 {preview.dry.added} 筆；已匯入過 {preview.dry.duplicates} 筆（同一張收據單號，不會重複新增）
                  {preview.dry.updated ? `；其中 ${preview.dry.updated} 筆入帳日或金額有變動，會更新` : ''}{skip.size ? `；選擇不新增 ${skip.size} 筆` : ''}
                </li>
                {preview.maybeDup.size > 0 && <li className="warn">{preview.maybeDup.size} 筆可能重複：同一戶、同期別已經有相同金額的繳費（收據單號不同），而且合計超過這期帳單。請在下表確認，重複的取消勾選「新增」；確實多繳的保留，會列入這戶的預收款。</li>}
                <li>{preview.withDepositDate === preview.rows.length ? '全部都有入帳日' : `${preview.rows.length - preview.withDepositDate} 筆沒有入帳日，視為尚未入帳（在途存款）`}</li>
                {(preview.deposits.count > 0 || preview.fines.count > 0) && (
                  <li>
                    {[preview.deposits.count ? `${preview.deposits.count} 筆是裝潢保證金（${preview.deposits.amount.toLocaleString('zh-TW')} 元）` : '', preview.fines.count ? `${preview.fines.count} 筆是罰款（${preview.fines.amount.toLocaleString('zh-TW')} 元）` : ''].filter(Boolean).join('、')}
                    {`：不銷管理費，記在那戶的帳卡；收支報表列${[preview.deposits.count ? `「${renovationSettings(data.settings).depositLabel}」` : '', preview.fines.count ? '「罰款收入」' : ''].join('')}，不算管理費收入。`}
                  </li>
                )}
                {preview.beforeStart.count > 0 && (
                  <li>
                    {preview.beforeStart.count} 筆（<Money value={preview.beforeStart.amount} /> 元）繳的是系統開始記帳（{preview.beforeStart.month}）以前的帳單，
                    這些月份沒有應繳，所以不銷帳，也不列預收或暫收；收入照樣列入繳費當月（當月繳當月的帳單算當期，期別較早的算「補繳以前月份」）。
                    要從更早的月份開始記帳，請先匯入那個月的每月應繳報表。
                  </li>
                )}
                {preview.held.count > 0 && (
                  <li>
                    {preview.held.count} 筆（<Money value={preview.held.amount} /> 元）期別 {preview.held.months.join('、')} 的每月應繳還沒匯入，先列暫收款；
                    匯入那個月的每月應繳報表後，會自動銷到期別的月份，不會拿去銷其他月份。
                  </li>
                )}
                {preview.mismatches > 0 && <li className="warn">{preview.mismatches} 筆繳費金額與帳單金額不同（多繳或少繳），按「確認匯入」後會逐筆請你確認要銷哪幾個月</li>}
                {preview.closedRows.length > 0 && <li className="warn">{preview.closedRows.length} 筆屬於已月結月份，將略過（如需補登請先解除該月結帳）</li>}
                {preview.issues.length > 0 && (
                  <li className="warn">
                    {preview.issues.length} 列未匯入：
                    {preview.issues.slice(0, 8).map((i) => `第${i.rowNumber}列 ${i.reason}`).join('；')}
                    {preview.issues.length > 8 ? '…' : ''}
                  </li>
                )}
              </ul>
              {preview.kindItems.length > 0 && (
                <section className="banner block">
                  <strong>這份報表有 {preview.kindItems.length} 個不是管理費的繳費項目，請確認類型</strong>
                  <span>
                    裝潢保證金、罰款不銷管理費，只記在那戶的帳卡；裝潢保證金之後到「日常記帳 → 裝潢保證金」結算退款。
                    名稱有「保證金」「罰款」的會自動帶入，選擇會記在「基本設定 → 帳單項目對應」，下次匯入自動套用。
                  </span>
                  <table className="compact-inputs">
                    <thead><tr><th>繳費項目（期別名稱）</th><th className="num">筆數</th><th className="num">合計金額</th><th>類型</th></tr></thead>
                    <tbody>
                      {preview.kindItems.map((k) => (
                        <tr key={k.name}>
                          <td>{k.example}</td>
                          <td className="num">{k.count}</td>
                          <td className="num"><Money value={k.amount} /></td>
                          <td>
                            <select aria-label={`${k.example} 的類型`} value={k.kind} onChange={(e) => setKindPicks({ ...kindPicks, [k.name]: e.target.value as PaymentKind })}>
                              {(Object.keys(PAYMENT_KIND_LABEL) as PaymentKind[]).map((x) => <option key={x} value={x}>{PAYMENT_KIND_LABEL[x]}</option>)}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              <p className="hint">
                逐筆確認：預設新增所有還沒匯入的款項；不要新增的取消勾選「新增」（例如重複上傳、或智生活重複列出的同一筆）。
                已匯入過的款項（同一張收據單號）不會再新增。同一戶分好幾筆繳的，會全部新增並依序銷帳，超過應繳的部分列入這戶的預收款。
              </p>
              <div className="form-row">
                <div className="seg">
                {(['all', 'new', 'dup', 'maybe'] as const).map((f) => (
                  <button key={f} className={rowFilter === f ? 'primary' : ''} onClick={() => setRowFilter(f)}>
                    {f === 'all' ? `全部（${preview.openRows.length}）` : f === 'new' ? `新的款項（${preview.dry.added + skip.size}）` : f === 'dup' ? `已匯入過（${preview.dry.duplicates}）` : `可能重複（${preview.maybeDup.size}）`}
                  </button>
                ))}
                </div>
                <input placeholder="搜尋戶別或所有權人" value={rowQ} onChange={(e) => setRowQ(e.target.value)} />
                <button onClick={() => setSkip(new Set())}>全部新增</button>
                <button onClick={() => setSkip(new Set(preview.openRows.filter((r) => isNew(preview.dry.status.get(r.rowNumber))).map((r) => r.rowNumber)))}>全部不新增</button>
              </div>
              <div className="table-wrap short">
                <table>
                  <thead>
                    <tr><th>新增</th><th>狀態</th><th>列</th><th>戶別</th><th>所有權人</th><th>期別</th><th>項目</th><th>繳費日</th><th>繳費方式</th><th className="num">金額</th><th className="num">手續費</th><th className="num">入帳金額</th><th>入帳日</th></tr>
                  </thead>
                  <tbody>
                    {preview.openRows
                      .filter((r) => {
                        const st = preview.dry.status.get(r.rowNumber);
                        if (rowFilter === 'new') return isNew(st);
                        if (rowFilter === 'dup') return !isNew(st);
                        if (rowFilter === 'maybe') return preview.maybeDup.has(r.rowNumber);
                        return true;
                      })
                      .filter((r) => !rowQ.trim() || `${r.unitNo} ${r.payerName}`.toUpperCase().includes(rowQ.trim().toUpperCase()))
                      .map((r) => {
                        const st = preview.dry.status.get(r.rowNumber);
                        const maybe = preview.maybeDup.has(r.rowNumber);
                        return (
                          <tr key={r.rowNumber} className={st === 'skipped' ? 'muted-row' : maybe ? 'attention' : ''}>
                            <td>
                              {isNew(st) && (
                                <input type="checkbox" aria-label={`新增第 ${r.rowNumber} 列`} checked={st !== 'skipped'} onChange={(e) => {
                                  const next = new Set(skip);
                                  if (e.target.checked) next.delete(r.rowNumber);
                                  else next.add(r.rowNumber);
                                  setSkip(next);
                                }} />
                              )}
                            </td>
                            <td>
                              <span className={`tag ${st === 'added' ? 'ok' : st === 'updated' ? 'warn' : ''}`}>{ROW_STATUS[st ?? 'duplicate']}</span>
                              {maybe && <span className="tag warn" title="同一戶、同期別已經有相同金額的繳費，而且合計超過這期帳單">可能重複</span>}
                            </td>
                            <td>{r.rowNumber}</td><td>{r.unitNo}</td><td>{r.payerName}</td><td>{r.billPeriod}</td>
                            <td>{r.item}{preview.kinds[billItemName(r.item)] && preview.kinds[billItemName(r.item)] !== 'fee' && <span className="tag purple">{PAYMENT_KIND_LABEL[preview.kinds[billItemName(r.item)]]}</span>}</td>
                            <td>{r.paidDate}</td><td>{r.channel}</td>
                            <td className="num"><Money value={r.amount} /></td><td className="num">{r.fee ? <Money value={r.fee} /> : ''}</td><td className="num"><Money value={r.depositAmount ?? r.amount - r.fee} /></td>
                            <td>{r.reportDepositDate || <span className="tag warn">尚未入帳</span>}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </Section>
          )}
        </>
      )}
      {review && (
        <ImportReview
          checks={review.checks}
          dryData={review.dryData}
          onCancel={() => setReview(null)}
          onDone={(decisions) => commit(review.batchId, review.result, decisions)}
        />
      )}
    </>
  );
}
