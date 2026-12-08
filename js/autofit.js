/* 얹다 — 문구 자동 맞춤 (작업 시작 시점의 틀)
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

  function fitText(text, options, measure) {
    throw new Error('fitText: 아직 구현되지 않았습니다');
  }

  return { fitText: fitText };
});
