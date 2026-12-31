<div align="center">

# 智生活管理費暨財務系統

**把智生活匯出的管理費報表，整理成財委每個月要交的帳。**

逐月銷帳 · 在途存款 · 收支報表 · 欠費催繳 · 零用金 · 深色／淺色

![版本](https://img.shields.io/badge/%E7%89%88%E6%9C%AC-1.0.3-2563eb) ![平台](https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows-0f172a) ![資料](https://img.shields.io/badge/%E8%B3%87%E6%96%99-%E5%8F%AA%E5%AD%98%E6%9C%AC%E6%A9%9F-16a34a)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/01-dashboard.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/01-dashboard.png">
  <img alt="總覽" src="docs/images/dark/01-dashboard.png">
</picture>

</div>

**介紹影片**（約 80 秒，主要功能與淺色／深色切換）

https://github.com/user-attachments/assets/b1d35ad9-959b-477a-bbb6-a65ed0f57786

> 畫面中的社區、戶別、人名與金額都是虛構的示範資料。

## 這是什麼

社區管委會用「智生活」收管理費，但智生活只給報表，財委每個月還是要自己算：

- 哪幾戶繳了、銷到哪個月？誰還欠幾期？
- 住戶繳了錢，什麼時候才撥進銀行？月底有多少在途存款？
- 收支報表、月報、管理費銷帳明細要怎麼印給委員簽名？

這套系統讀進智生活的「管理費匯入範本」和「管理費入帳報表」，自動完成上面這些事。

- **免安裝、免網路**：解壓縮後雙擊 `社區帳務管理.exe`，就會用 Edge 的應用程式模式開啟獨立視窗，沒有網址列和分頁，用起來就像一般程式。
- **資料只存在這台電腦**：所有紀錄都在 exe 旁邊的 `data` 資料夾，每天自動備份，換電腦整個資料夾帶走即可。
- **跟著智生活走**：戶別一律使用智生活的「戶別代碼」，每月匯入報表就好，不用重打資料。
- **深色／淺色都能用**：畫面預設深色，右上角一鍵切換；報表與列印一律維持原本的彩色格式。
- **選單可以收合**：左邊的浮動選單可以收合成只剩圖示，把畫面留給表格；滑鼠移到圖示上會顯示名稱。

## 主要功能

### 1. 匯入每月應繳報表，戶別與所有權人一起比對

從智生活匯出「管理費匯入範本」直接匯入。檔案內的戶別預設全部匯入，不需要管理的戶別（例如管理室）勾選「排除」即可。
每次匯入都會比對所有權人：換人的戶別要選擇「從帳單月份起變更」，**之前月份的紀錄不會被改掉**。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/02-bill-import.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/02-bill-import.png">
  <img alt="匯入每月應繳報表" src="docs/images/dark/02-bill-import.png">
</picture>

### 2. 帳單項目對應基準，不同的逐戶確認

智生活會把逾期金額加在當期帳單上。系統用你設定的「基準與費率」（坪數費、汽車位清潔費、機車位清潔費……）拆出本期應繳與帳單內含的逾期，**逾期不會被重複計算**。
帳單金額和基準不同的會逐戶列出，選「更新基準」或「不更新」後才能匯入。
帳單上的沖銷項目（年繳沖銷、預繳沖銷……名稱不拘）對應到「沖銷」後，會用沖銷金額從這戶的預收款扣除；啟用前就已年繳、半年繳的戶別，可以在「期初預收款」輸入還剩多少，**匯入前或匯入後輸入都可以**，已匯入的月份會自動改由預收款沖銷。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/03-bill-diffs.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/03-bill-diffs.png">
  <img alt="和基準不同的逐戶確認" src="docs/images/dark/03-bill-diffs.png">
</picture>

選過的項目對應都記在「基本設定 → 帳單項目對應」，可以修改、刪除，也能在匯入前先新增。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/13-bill-map.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/13-bill-map.png">
  <img alt="帳單項目對應" src="docs/images/dark/13-bill-map.png">
</picture>

### 3. 基準與費率：坪數計費、加收、年繳季繳

費率方案可以依坪數計算或固定金額，每戶另外加收車位清潔費並設定數量，也可以設定年繳、季繳與起始月份。
調整費率只影響之後匯入的月份，已匯入的月份保留當時的基準。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/05-baseline.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/05-baseline.png">
  <img alt="基準與費率" src="docs/images/dark/05-baseline.png">
</picture>

### 4. 所有權人變更紀錄

點所有權人可以看到每一段期間的所有權人，也能手動新增變更、修正錯字。
每月應繳、帳卡、管理費銷帳都會依月份顯示**當時**的所有權人。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/06-owner-history.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/06-owner-history.png">
  <img alt="所有權人紀錄" src="docs/images/dark/06-owner-history.png">
</picture>

### 5. 每月應繳一覽

選月份就能看到每戶的本期基準、智生活帳單、帳單內含逾期與本月應繳。這裡只能查看，應繳一律來自智生活報表。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/04-month-dues.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/04-month-dues.png">
  <img alt="每月應繳" src="docs/images/dark/04-month-dues.png">
</picture>

### 6. 逐月銷帳與欠費總表

匯入「管理費入帳報表」後，每筆繳款自動銷帳：先照期別，再從最早未繳的月份往後銷。金額和帳單不同時，會跳出視窗讓你決定要銷哪個月。
同一份報表重複上傳時可以逐筆選擇要不要新增；期別在系統開始記帳之前的繳款（繳的是啟用前的帳單）不會拿去銷之後的月份，也不會被算成暫收款；
期別的每月應繳還沒匯入的繳款先列暫收款，帳單匯入後自動銷到期別的月份。
月份總表一眼看出誰欠了哪幾期，換過所有權人的戶別會標示「曾變更」。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/07-arrears.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/07-arrears.png">
  <img alt="欠費月份總表" src="docs/images/dark/07-arrears.png">
</picture>

### 7. 戶別帳卡

每戶的逐月應繳、已銷、未繳與每筆繳款的銷帳情形，可以列印給住戶，也可以手動調整銷帳。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/08-unit-card.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/08-unit-card.png">
  <img alt="戶別帳卡" src="docs/images/dark/08-unit-card.png">
</picture>

### 8. 撥款對帳與在途存款

入帳日一律採用智生活報表上的日期，依入帳日與繳費方式分組，拿存摺逐筆核對。月底前還沒撥入銀行的款項，自動列為在途存款。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/09-deposits.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/09-deposits.png">
  <img alt="撥款對帳" src="docs/images/dark/09-deposits.png">
</picture>

### 9. 月結與收支報表

月結依序列出收支明細表、管理費入帳及在途存款、結存表，確認後結帳鎖定。
收支報表可切換月報與年報。月報可列印彩色「財務收支總表」（附帳戶匯總、預收款項變動與應收（未繳）管理費變動，欄位名稱可在基本設定修改）、管理費銷帳明細與預收款項銷帳紀錄（逐戶預收款增減與沖銷明細），年報可列印 1～12 月與全年報表，都附簽章欄。月結與收支報表進入時預設顯示本月。
管理費銷帳的「本月已銷帳」包含本月全部管理費繳款（補繳以前月份、起始月前的帳單也算，罰款與裝潢保證金不算）；選「依入帳日認列」時，本月繳款會等於撥入銀行的管理費，可以直接和存摺對帳。
財務收支總表的固定／非固定在「基本設定 → 收支科目」勾選；匯入的管理費可以只把本期收入列為固定，逾期、預收、暫收另外決定。
本月有繳款銷到以前月份時，要先在「逾期款項」把每一筆歸類到報表科目（例如「10月逾期汽車清潔費」，相同科目可以合併成一筆），歸類完才能列印月報；也可以列印逐戶的逾期銷帳明細（附簽章欄）。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/10-month-close.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/10-month-close.png">
  <img alt="月結" src="docs/images/dark/10-month-close.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/11-statement.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/11-statement.png">
  <img alt="收支報表" src="docs/images/dark/11-statement.png">
</picture>

### 10. 罰款與裝潢保證金

帳單上的罰款、裝潢保證金對應到這兩種項目後，不列入每月應繳也不算欠費，只記在那戶的帳卡，繳款照樣入帳，報表另外列「罰款收入」「裝潢保證金」。
入帳報表裡不是管理費的繳費項目（例如「115年度裝潢保證金」）匯入時可以選擇類型，選過的會記住。
「日常記帳 → 裝潢保證金」可以設定多種保證金費率方案（保護費、清潔費，單筆或每日），每戶獨立管理收款、施工開始日與套用的方案；
完工後結算，跳出視窗顯示保證金、各項扣款與應退金額，選擇列入本月或下個月月報，分開輸入退款與匯款手續費，手續費可以單獨呈現或併入退款整筆呈現。報表上不顯示戶別、多戶合併成一筆，名稱可以修改，也可以勾選列為固定支出。
建立系統前就已收、已含在帳戶期初餘額的保證金，登錄時勾「建立系統前已收」，只記在那戶，不影響帳戶餘額和報表。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/16-renovation-settle.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/16-renovation-settle.png">
  <img alt="裝潢保證金結算" src="docs/images/dark/16-renovation-settle.png">
</picture>

### 11. 合約管理與財產管理

側欄「合約與財產」記錄簽約廠商的合約（金額與每月／每季／每半年／每年帳務週期、到期日），以及有有效期的設備、要定期更新的證書和政府固定申報（預先載入透保水檢查、消防申報、公安申報，可自訂每幾年、幾月底前）。
合約與設備證書到期前 3 個月、政府申報期限前半年起持續高亮（提醒時間可在基本設定分別調整），側欄與總覽也會提醒；不續約的合約勾「到期不續約」就不再提醒；每一項都能展開看每次修改的到期日（或申報月份）與修改時間，紀錄可以刪除。

### 12. 零用金

零用金逐筆記錄、自動計算餘額，每月一鍵產生「零用金撥補」。收支報表只會出現撥補這一筆。結存表的零用金在撥補的月份列出存入與補回的花費，期末回到定額。撥補預設列入下個月的月報（例如 11 月的零用金在 12 月撥補，列在 12 月的月報），也可以選擇列在當月。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/12-petty-cash.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/12-petty-cash.png">
  <img alt="零用金" src="docs/images/dark/12-petty-cash.png">
</picture>

### 13. 深色／淺色模式與可收合的選單

畫面預設深色，右上角的「淺色／深色」可以隨時切換，選擇會記在資料裡。收支報表、財務收支總表、管理費銷帳、催繳單在任何模式下都維持原本的彩色格式，列印也一律是白底。這份說明裡的截圖會跟著 GitHub 的淺色／深色外觀自動切換。

左邊選單最上方的按鈕可以把選單收合成只剩圖示，滑鼠移到圖示上會顯示名稱；「撥款對帳」上的數字是還沒拿存摺核對的撥款筆數。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark/15-sidebar-collapsed.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/light/15-sidebar-collapsed.png">
  <img alt="收合的選單" src="docs/images/dark/15-sidebar-collapsed.png">
</picture>

## 開始使用

1. 解壓縮 `社區帳務管理-v1.0.3.zip`，放到例如 `D:\社區帳務管理`（不要在壓縮檔裡直接執行）。
2. 雙擊 `社區帳務管理.exe`。系統在背景執行，並以 Edge 應用程式模式開啟系統視窗（沒有 Edge 時用 Chrome，都沒有才用預設瀏覽器），第一次開啟會播放使用說明動畫。
   - Windows 若顯示「Windows 已保護您的電腦」，請按「其他資訊」→「仍要執行」。
   - 防毒軟體若封鎖，請把整個資料夾加入例外清單。
3. 依畫面上的步驟建立資料：
   1. 從智生活後台「繳費單列表」匯出管理費匯入範本。
   2. 「匯入智生活報表 → 每月應繳報表」匯入，建立戶別與所有權人（不需要的戶別勾選排除）。
   3. 「戶別與月費 → 基準與費率」建立費率方案並套用到每戶。
   4. 再匯入同一份範本，建立每月應繳。
   5. 「基本設定 → 戶數與銷帳」確認總戶數與帳務起始月。
4. 要結束時，按左下角的「結束系統」，資料存好後視窗會自動關閉。直接關掉視窗時系統仍在背景執行，再雙擊 exe 會重新開啟視窗。

### 每月作業

| 步驟 | 頁面 | 做什麼 |
|---|---|---|
| 1 | 匯入智生活報表 → 每月應繳報表 | 匯入當月管理費匯入範本，確認和基準、所有權人不同的戶別 |
| 2 | 匯入智生活報表 → 入帳報表 | 匯入管理費入帳報表，自動銷帳、計算在途存款 |
| 3 | 撥款對帳 | 拿存摺核對撥款 |
| 4 | 收支記帳、零用金 | 登錄其他收入與支出、產生零用金撥補 |
| 5 | 月結／在途存款 | 檢查後匯出 Excel、結帳鎖定 |
| 6 | 收支報表 | 列印月報、管理費銷帳、預收款項銷帳紀錄給委員簽名 |

完整操作說明請看 [docs/使用說明.txt](docs/使用說明.txt)。打包時會同時產生圖文版 `使用說明.html` 放進壓縮檔。

## 資料與安全

- 所有資料存在 exe 旁邊的 `data/ledger.json`，每天第一次存檔前自動備份到 `data/backups/`（只保留最近 30 天）。
- 「備份與還原」可以下載完整備份，也能還原任一天的備份檔。
- 重複匯入同一份報表不會重複計算；已月結的月份會鎖定，不能再匯入或修改。
- 每一次修改都記在操作紀錄裡。

## 開發

前端是 Vite + React + TypeScript 的單一 HTML 檔，由 Go 啟動程式（只用標準函式庫）內嵌並提供服務，資料透過 `/api/data` 存到 `data/ledger.json`。Windows 版以背景程式執行，沒有主控台視窗，畫面用 Edge／Chrome 的 `--app` 應用程式模式開啟。

```bash
npm install
npm run dev             # 開發伺服器 http://localhost:5180
npm test                # vitest 單元測試
npm run typecheck
npm run start:mac       # 編譯 Mac 版啟動程式並執行，資料放在 dev-app/data
npm run build           # 打包 Windows 版到 release/社區帳務管理-v<版本>.zip
npm run test:launcher   # 啟動程式的 Go 測試（沒有安裝 Go 時用 Docker）
```

| 功能 | 程式位置 |
|---|---|
| 報表解析（標題列偵測、欄位別名、民國年、Big5 CSV） | [src/lib/parser.ts](src/lib/parser.ts)、[src/lib/dates.ts](src/lib/dates.ts) |
| 每月應繳匯入、基準比對、帳單內含逾期 | [src/lib/bills.ts](src/lib/bills.ts)、[src/lib/dues.ts](src/lib/dues.ts)、[src/components/BillImport.tsx](src/components/BillImport.tsx) |
| 費率方案、加收、繳費週期 | [src/lib/fees.ts](src/lib/fees.ts) |
| 所有權人紀錄、匯入時排除戶別 | [src/lib/owners.ts](src/lib/owners.ts) |
| 逐月銷帳、欠費、帳卡 | [src/lib/allocation.ts](src/lib/allocation.ts) |
| 在途存款、月報、帳戶餘額 | [src/lib/ledger.ts](src/lib/ledger.ts) |
| 收支報表 | [src/lib/statement.ts](src/lib/statement.ts) |
| Excel 匯出 | [src/lib/xlsxio.ts](src/lib/xlsxio.ts) |
| 資料儲存與備份 | [launcher/main.go](launcher/main.go)、[src/lib/storage.ts](src/lib/storage.ts) |
| 打包與使用說明 | [scripts/package-release.mjs](scripts/package-release.mjs)、[scripts/guide-html.mjs](scripts/guide-html.mjs) |
