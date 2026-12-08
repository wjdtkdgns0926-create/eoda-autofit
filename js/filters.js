/* 얹다 — 이미지 보정 (밝기·대비·채도·흑백)
 * 브라우저마다 지원이 다른 ctx.filter 대신 픽셀을 직접 계산해서,
 * 어느 브라우저에서든 미리보기와 저장 파일이 같게 나온다.
 * 값 범위: brightness·contrast·saturation -1 ~ 1 (0이 원본), grayscale true/false
 */
(function (E) {
  'use strict';

  E.isNeutralAdjust = function (a) {
    return !a || (!a.brightness && !a.contrast && !a.saturation && !a.grayscale);
  };

  E.applyAdjust = function (ctx, W, H, a) {
    if (E.isNeutralAdjust(a)) return;
    const data = ctx.getImageData(0, 0, W, H);
    const d = data.data;
    const bOff = a.brightness * 128;                              // 밝기: ±128
    const cK = a.contrast >= 0 ? 1 + a.contrast * 2 : 1 + a.contrast; // 대비: 0 ~ 3배
    const sK = a.grayscale ? 0 : 1 + a.saturation;                  // 채도: 0 ~ 2배
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (sK !== 1) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = l + (r - l) * sK; g = l + (g - l) * sK; b = l + (b - l) * sK;
      }
      d[i] = (r - 128) * cK + 128 + bOff;       // Uint8ClampedArray가 0~255로 잘라 준다
      d[i + 1] = (g - 128) * cK + 128 + bOff;
      d[i + 2] = (b - 128) * cK + 128 + bOff;
    }
    ctx.putImageData(data, 0, 0);
  };
})(window.Eonda);
