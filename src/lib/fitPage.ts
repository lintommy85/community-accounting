/** A4 直印扣掉 10mm 頁邊後的可印範圍（和 styles.css 的 @page 一致）；高度留一點餘裕，避免四捨五入多出一頁。 */
const PAGE_WIDTH_MM = 190;
const PAGE_HEIGHT_MM = 277;
const HEIGHT_MARGIN = 0.985;
const MIN_SCALE = 0.4;
const STEP = 0.01;

/** 從 100% 往下找，第一個放得進一頁的縮放比例；heightAt 是該比例縮放後的高度。放不進時用最小比例。 */
export function fitScale(heightAt: (scale: number) => number, pageHeight: number): number {
  for (let i = 0; ; i++) {
    const scale = Math.round((1 - i * STEP) * 100) / 100;
    if (scale <= MIN_SCALE) return MIN_SCALE;
    if (heightAt(scale) <= pageHeight) return scale;
  }
}

/**
 * 列印前把內容縮成一頁 A4：在畫面外用紙張寬度量高度，超過一頁才縮小（縮小後每行可放的字變多，所以逐級重新量）。
 * 回傳還原用的函式，列印後呼叫。
 */
export function fitToOnePage(el: HTMLElement): () => void {
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:-10000px;top:0;visibility:hidden;width:${PAGE_WIDTH_MM}mm`;
  const copy = el.cloneNode(true) as HTMLElement;
  box.className = el.parentElement?.className.replace('print-only', '') ?? '';
  box.appendChild(copy);
  document.body.appendChild(box);
  try {
    const pageHeight = ((box.getBoundingClientRect().width / PAGE_WIDTH_MM) * PAGE_HEIGHT_MM) * HEIGHT_MARGIN;
    const scale = fitScale((s) => {
      copy.style.setProperty('zoom', String(s));
      return box.getBoundingClientRect().height;
    }, pageHeight);
    el.style.setProperty('zoom', String(scale));
  } finally {
    box.remove();
  }
  return () => el.style.removeProperty('zoom');
}
