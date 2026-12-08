/* 얹다 — 자르기 도구 (비파괴)
 * 원본은 그대로 두고, 원본 안의 자를 영역만 0~1 좌표 { x, y, w, h, lock }로 기억한다.
 * lock: 'output' 출력 비율 고정 | 'original' 원본 비율 고정 | 'free' 자유
 * 출력 비율 고정일 때는 비율을 바꾸면 영역도 같은 중심을 유지한 채 새 비율로 다시 계산된다.
 */
(function (E) {
  'use strict';

  const MIN = 0.04; // 최소 크기(원본 한 변의 4%)
  const $ = (id) => document.getElementById(id);

  /* 0~1 좌표계에서의 가로/세로 비. 자유 비율이면 null */
  E.cropAspectN = function (img, lock, ratioKey) {
    if (lock === 'free') return null;
    const R = E.RATIOS[ratioKey] || E.RATIOS['4:5'];
    const A = lock === 'original' ? img.width / img.height : R.w / R.h;
    return A * img.height / img.width;
  };

  /* 주어진 비율로, 중심을 지키며 원본 안에 들어가는 영역. area를 주면 넓이도 비슷하게 유지 */
  function fit(an, cx, cy, area) {
    let w, h;
    if (area) { w = Math.sqrt(area * an); h = w / an; }
    else { w = 1; h = 1 / an; }
    if (w > 1) { w = 1; h = 1 / an; }
    if (h > 1) { h = 1; w = an; }
    w = Math.min(1, w); h = Math.min(1, h);
    const x = E.clamp(cx - w / 2, 0, 1 - w);
    const y = E.clamp(cy - h / 2, 0, 1 - h);
    return { x: x, y: y, w: w, h: h };
  }

  E.defaultCrop = function (img, ratioKey, lock) {
    lock = lock || 'output';
    const an = E.cropAspectN(img, lock, ratioKey);
    const r = an ? fit(an, 0.5, 0.5) : { x: 0, y: 0, w: 1, h: 1 };
    r.lock = lock;
    return r;
  };

  E.reshapeCrop = function (c, an) {
    const r = fit(an, c.x + c.w / 2, c.y + c.h / 2, c.w * c.h);
    r.lock = c.lock;
    return r;
  };

  /* 출력 비율을 바꿨을 때: 출력 비율 고정이면 새 비율로 다시 맞춘다 */
  E.cropForRatio = function (img, crop, ratioKey) {
    if (!img || !crop || crop.lock !== 'output') return crop;
    return E.reshapeCrop(crop, E.cropAspectN(img, 'output', ratioKey));
  };

  /* 자른 영역의 비율이 출력 비율과 다르면 true (가장자리가 조금 더 잘림) */
  E.cropMismatch = function (img, crop, ratioKey) {
    if (!img || !crop) return false;
    const R = E.RATIOS[ratioKey];
    const a = (crop.w * img.width) / (crop.h * img.height);
    return Math.abs(a / (R.w / R.h) - 1) > 0.01;
  };

  /* ---------- 자르기 모드 화면 ---------- */
  let ctx = null;      // { state, canvas, wrap, onEnter, onExit }
  let box = null;      // 편집 중인 영역
  let drag = null;

  const Crop = {
    active: false,

    init: function (c) {
      ctx = c;
      document.querySelectorAll('[data-lock]').forEach((b) => b.addEventListener('click', () => Crop.setLock(b.dataset.lock)));
      $('btnCropApply').addEventListener('click', () => Crop.apply());
      $('btnCropCancel').addEventListener('click', () => Crop.cancel());
      $('btnCropReset').addEventListener('click', () => Crop.reset());
      ctx.wrap.addEventListener('pointerdown', onDown);
      ctx.wrap.addEventListener('pointermove', onMove);
      ctx.wrap.addEventListener('pointerup', onUp);
      ctx.wrap.addEventListener('pointercancel', onUp);
      window.addEventListener('resize', () => { if (Crop.active) place(); });
      document.addEventListener('keydown', (e) => {
        if (!Crop.active) return;
        if (e.key === 'Enter') { e.preventDefault(); Crop.apply(); }
        else if (e.key === 'Escape') { e.preventDefault(); Crop.cancel(); }
      });
    },

    enter: function () {
      const S = ctx.state;
      if (!S.image) { E.toast('먼저 이미지를 불러와 주세요.', 'warn'); return; }
      Crop.active = true;
      box = S.crop ? Object.assign({}, S.crop) : E.defaultCrop(S.image, S.design.ratio, 'output');
      if (!box.lock) box.lock = 'output';
      E.renderCropView(ctx.canvas, S.image);
      document.body.classList.add('is-cropping');
      $('cropBar').hidden = false;
      $('cropBox').hidden = false;
      ctx.onEnter();
      syncLock();
      requestAnimationFrame(place);
    },

    apply: function () {
      if (!Crop.active) return;
      const S = ctx.state;
      const full = box.x <= 0.0005 && box.y <= 0.0005 && box.w >= 0.999 && box.h >= 0.999 && box.lock !== 'output';
      S.crop = full ? null : { x: box.x, y: box.y, w: box.w, h: box.h, lock: box.lock };
      exit();
      E.toast(S.crop ? '자르기를 적용했어요.' : '원본 전체를 사용해요.', 'ok');
    },

    cancel: function () {
      if (!Crop.active) return;
      exit();
    },

    reset: function () {
      const S = ctx.state;
      box = box.lock === 'output' ? E.defaultCrop(S.image, S.design.ratio, 'output') : { x: 0, y: 0, w: 1, h: 1, lock: box.lock };
      if (box.lock === 'original') box = Object.assign(fit(E.cropAspectN(S.image, 'original'), 0.5, 0.5), { lock: 'original' });
      place();
    },

    setLock: function (lock) {
      const S = ctx.state;
      box.lock = lock;
      const an = E.cropAspectN(S.image, lock, S.design.ratio);
      if (an) box = E.reshapeCrop(box, an);
      syncLock();
      place();
    },

    /* 자동 검사용: 편집 중인 영역 */
    current: function () { return box ? Object.assign({}, box) : null; }
  };
  E.Crop = Crop;

  function exit() {
    Crop.active = false;
    drag = null;
    document.body.classList.remove('is-cropping');
    $('cropBar').hidden = true;
    $('cropBox').hidden = true;
    ctx.onExit();
  }

  function syncLock() {
    document.querySelectorAll('[data-lock]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lock === box.lock)));
  }

  function place() {
    if (!Crop.active) return;
    const c = ctx.canvas;
    const el = $('cropBox');
    const dw = c.clientWidth, dh = c.clientHeight;
    el.style.left = (box.x * dw) + 'px';
    el.style.top = (box.y * dh) + 'px';
    el.style.width = (box.w * dw) + 'px';
    el.style.height = (box.h * dh) + 'px';
    const img = ctx.state.image;
    $('cropInfo').textContent = Math.round(box.w * img.width) + '×' + Math.round(box.h * img.height) + 'px';
  }

  function point(e) {
    const r = ctx.canvas.getBoundingClientRect();
    return { u: E.clamp((e.clientX - r.left) / r.width, 0, 1), v: E.clamp((e.clientY - r.top) / r.height, 0, 1) };
  }

  function onDown(e) {
    if (!Crop.active || e.button !== 0) return;
    const h = e.target.dataset && e.target.dataset.h;
    const p = point(e);
    let mode = h || null;
    if (!mode) {
      const inside = p.u >= box.x && p.u <= box.x + box.w && p.v >= box.y && p.v <= box.y + box.h;
      if (!inside) return;
      mode = 'move';
    }
    drag = { mode: mode, p0: p, b0: Object.assign({}, box) };
    ctx.wrap.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  }

  function onMove(e) {
    if (!Crop.active || !drag) return;
    const p = point(e);
    const b0 = drag.b0;
    if (drag.mode === 'move') {
      box.x = E.clamp(b0.x + (p.u - drag.p0.u), 0, 1 - b0.w);
      box.y = E.clamp(b0.y + (p.v - drag.p0.v), 0, 1 - b0.h);
    } else {
      const sx = drag.mode.includes('e') ? 1 : -1;
      const sy = drag.mode.includes('s') ? 1 : -1;
      const ax = sx > 0 ? b0.x : b0.x + b0.w;   // 고정되는 반대쪽 모서리
      const ay = sy > 0 ? b0.y : b0.y + b0.h;
      const maxW = sx > 0 ? 1 - ax : ax;
      const maxH = sy > 0 ? 1 - ay : ay;
      let w = Math.max(MIN, sx > 0 ? p.u - ax : ax - p.u);
      let h = Math.max(MIN, sy > 0 ? p.v - ay : ay - p.v);
      const an = E.cropAspectN(ctx.state.image, box.lock, ctx.state.design.ratio);
      if (an) {
        w = Math.max(w, h * an);
        h = w / an;
        if (w > maxW) { w = maxW; h = w / an; }
        if (h > maxH) { h = maxH; w = h * an; }
      } else {
        w = Math.min(w, maxW);
        h = Math.min(h, maxH);
      }
      box.w = w; box.h = h;
      box.x = sx > 0 ? ax : ax - w;
      box.y = sy > 0 ? ay : ay - h;
    }
    place();
  }

  function onUp() { drag = null; }
})(window.Eonda);
