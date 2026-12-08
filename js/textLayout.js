/* 얹다 — 문구 줄바꿈
 * - 띄어쓰기가 있으면 어절 단위로 줄을 바꿈
 * - 한 어절이 폭보다 길면 글자(그래핌) 단위로 나눔 → 띄어쓰기 없는 한글, 긴 URL도 안전
 * - 이모지(ZWJ 조합, 국기, 피부색)는 Intl.Segmenter로 한 덩어리로 다뤄 중간에 잘리지 않음
 */
(function (E) {
  'use strict';

  const seg = (typeof Intl !== 'undefined' && Intl.Segmenter)
    ? new Intl.Segmenter('ko', { granularity: 'grapheme' })
    : null;

  E.graphemes = function (s) {
    if (seg) return Array.from(seg.segment(s), (x) => x.segment);
    return Array.from(s);
  };

  /* 최대 max(UTF-16 길이)까지, 이모지·결합 문자를 쪼개지 않고 자른다. cut: 잘린 글자(그래핌) 수 */
  E.limitText = function (s, max) {
    s = String(s);
    if (s.length <= max) return { text: s, cut: 0 };
    const g = E.graphemes(s);
    let len = 0, i = 0;
    while (i < g.length && len + g[i].length <= max) { len += g[i].length; i++; }
    return { text: g.slice(0, i).join(''), cut: g.length - i };
  };

  E.wrapText = function (ctx, text, maxWidth) {
    const lines = [];
    const paras = String(text).replace(/\r\n?/g, '\n').split('\n');
    const fits = (s) => ctx.measureText(s).width <= maxWidth;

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
        for (const g of E.graphemes(tok)) {
          if (line === '' || fits(line + g)) { line += g; }
          else { lines.push(line); line = g; wrapped = true; }
        }
      }
      lines.push(line.replace(/\s+$/, ''));
    }
    return lines;
  };
})(window.Eonda);
