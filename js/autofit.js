/* 얹다 — 문구 자동 맞춤
 *
 * fitText(text, options, measure) → { fontSize, lines, truncated }
 *   options.width     글상자 폭 (measure와 같은 단위)
 *   options.maxLines  최대 줄 수 (1 미만이면 1로 본다)
 *   options.maxSize   시작 글자 크기
 *   options.minSize   가장 작게 줄일 수 있는 글자 크기 (maxSize보다 크면 maxSize로 본다)
 *   options.step      한 번에 줄이는 크기 (생략 시 1)
 *   measure(str, px)  글자 크기 px로 str을 그렸을 때의 폭
 *
 * 규칙은 HANDOFF.md의 "목표"와 tests/autofit.test.mjs를 따른다.
 *
 * 브라우저에서는 window.Eonda.fitText, Node에서는 require('./js/autofit.js').fitText 로 쓴다.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.Eonda) Object.assign(root.Eonda, api);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const seg = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? new Intl.Segmenter('ko', { granularity: 'grapheme' })
    : null;

  function graphemes(s) {
    if (seg) return Array.from(seg.segment(s), (x) => x.segment);
    return Array.from(s);
  }

  /* js/textLayout.js의 wrapText와 같은 규칙. 폭만 measure(str, px)로 잰다. */
  function wrapLines(text, maxWidth, px, measure) {
    const lines = [];
    const paras = String(text).replace(/\r\n?/g, '\n').split('\n');
    const fits = (s) => measure(s, px) <= maxWidth;

    for (const para of paras) {
      if (para === '') { lines.push(''); continue; }
      const tokens = para.match(/\s+|\S+/g) || [];
      let line = '';
      let wrapped = false;

      for (const tok of tokens) {
        const isSpace = /^\s+$/.test(tok);
        if (isSpace && line === '' && wrapped) continue; // 줄바꿈 직후의 공백은 버림
        if (fits(line + tok)) { line += tok; continue; }
        if (isSpace) { lines.push(line.replace(/\s+$/, '')); line = ''; wrapped = true; continue; }
        if (line.trim() !== '') { lines.push(line.replace(/\s+$/, '')); line = ''; wrapped = true; }
        if (fits(tok)) { line = tok; continue; }
        for (const g of graphemes(tok)) {
          if (line === '' || fits(line + g)) { line += g; }
          else { lines.push(line); line = g; wrapped = true; }
        }
      }
      lines.push(line.replace(/\s+$/, ''));
    }
    return lines;
  }

  const ELLIPSIS = '\u2026';

  /* 끝에서부터 그래핌을 하나씩 지우고 끝 공백을 없앤 뒤 …를 붙여, 폭 안에 드는 가장 긴 형태 */
  function ellipsize(line, maxWidth, px, measure) {
    const g = graphemes(line);
    for (let n = g.length; n >= 0; n--) {
      const cand = g.slice(0, n).join('').replace(/\s+$/, '') + ELLIPSIS;
      if (measure(cand, px) <= maxWidth) return cand;
    }
    return ELLIPSIS;
  }

  function fitText(text, options, measure) {
    const o = options || {};
    const width = Number(o.width);
    const maxSize = Number(o.maxSize);
    let minSize = Number(o.minSize);
    if (!(minSize <= maxSize)) minSize = maxSize;
    let maxLines = Math.floor(Number(o.maxLines));
    if (!(maxLines >= 1)) maxLines = 1;
    let step = Number(o.step);
    if (!(step > 0)) step = 1;

    const str = text == null ? '' : String(text);
    if (str.trim() === '') return { fontSize: maxSize, lines: [], truncated: false };

    const ok = (lines, px) => lines.length <= maxLines &&
      lines.every((ln) => measure(ln, px) <= width);

    // 부동소수 누적 오차를 피하려고 i번째 크기를 maxSize - i*step으로 계산
    for (let i = 0; ; i++) {
      const px = maxSize - i * step;
      if (px < minSize - 1e-9) break;
      const lines = wrapLines(str, width, px, measure);
      if (ok(lines, px)) return { fontSize: px, lines: lines, truncated: false };
    }

    const lines = wrapLines(str, width, minSize, measure).slice(0, maxLines);
    lines[lines.length - 1] = ellipsize(lines[lines.length - 1], width, minSize, measure);
    return { fontSize: minSize, lines: lines, truncated: true };
  }

  return { fitText: fitText, fitWrapLines: wrapLines };
});
