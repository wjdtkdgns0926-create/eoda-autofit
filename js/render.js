/* 얹다 — 단일 렌더 함수
 * 미리보기와 다운로드는 같은 캔버스, 같은 함수, 같은 출력 해상도를 쓴다.
 * 화면에서는 CSS로 축소해서 보여줄 뿐이라 두 결과가 어긋날 수 없다.
 * 모든 위치·크기는 0~1 비율 값이라 비율을 바꿔도 레이아웃이 유지된다.
 *
 * 레이어마다 돌려주는 배치 정보(info):
 *   cx, cy  중심(캔버스 px) · rot 회전(도) · local 회전 전 중심 기준 상자 · bounds 회전 후 화면상 외곽 상자
 *   선택 테두리, 끌기·회전 판정, 넘침 경고에 쓴다.
 */
(function (E) {
  'use strict';

  E.fontString = function (L, px) {
    return (L.fontWeight || 700) + ' ' + px.toFixed(2) + 'px ' + E.fontCss(L.fontFamily);
  };

  /* 자르기 영역(0~1)을 원본 픽셀 영역으로. 없으면 원본 전체 */
  E.cropRect = function (img, crop) {
    if (!crop) return { sx: 0, sy: 0, sw: img.width, sh: img.height };
    return { sx: crop.x * img.width, sy: crop.y * img.height, sw: crop.w * img.width, sh: crop.h * img.height };
  };

  /* 배경 이미지: 자르기 → 출력 크기에 맞춰 채우기 → 보정.
   * 결과를 캐시해 두어, 문구만 바꿀 때는 픽셀 연산을 다시 하지 않는다. */
  const imgCache = { key: '', canvas: null };
  function backgroundLayer(state, W, H) {
    const img = state.image;
    const adj = state.design.adjust || E.defaultAdjust();
    const key = [img.id, W, H, JSON.stringify(state.crop || null), JSON.stringify(adj)].join('|');
    if (imgCache.key === key && imgCache.canvas) return imgCache.canvas;
    const oc = imgCache.canvas || document.createElement('canvas');
    oc.width = W; oc.height = H;
    const octx = oc.getContext('2d', { willReadFrequently: true });
    octx.clearRect(0, 0, W, H);
    const r = E.cropRect(img, state.crop);
    const scale = Math.max(W / r.sw, H / r.sh);
    const dw = r.sw * scale, dh = r.sh * scale;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(img.el, r.sx, r.sy, r.sw, r.sh, (W - dw) / 2, (H - dh) / 2, dw, dh);
    E.applyAdjust(octx, W, H, adj);
    imgCache.key = key;
    imgCache.canvas = oc;
    return oc;
  }

  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* 그라데이션 오버레이: 글씨가 잘 보이도록 사진 위·아래를 어둡게(또는 원하는 색으로) */
  function drawOverlay(ctx, W, H, o) {
    if (!o || o.type === 'none' || o.opacity <= 0) return;
    const [r, g, b] = hexRgb(o.color);
    const c = (a) => 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    ctx.save();
    if (o.type === 'full') {
      ctx.fillStyle = c(o.opacity);
    } else {
      const grad = o.type === 'bottom'
        ? ctx.createLinearGradient(0, H * 0.3, 0, H)
        : ctx.createLinearGradient(0, H * 0.7, 0, 0);
      grad.addColorStop(0, c(0));
      grad.addColorStop(0.55, c(o.opacity * 0.6));
      grad.addColorStop(1, c(o.opacity));
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* ---------- 배치 정보 ---------- */
  function makeInfo(L, cx, cy, local, W, H, extra) {
    const rot = L.rotation || 0;
    const t = rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const xs = [], ys = [];
    for (const [lx, ly] of [[local.l, local.t], [local.r, local.t], [local.r, local.b], [local.l, local.b]]) {
      xs.push(cx + lx * c - ly * s);
      ys.push(cy + lx * s + ly * c);
    }
    const bounds = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    return Object.assign({
      id: L.id, type: L.type, cx: cx, cy: cy, rot: rot, local: local, bounds: bounds,
      overflow: bounds.left < -0.5 || bounds.top < -0.5 || bounds.right > W + 0.5 || bounds.bottom > H + 0.5,
      empty: false, lineCount: 1, lines: []
    }, extra || {});
  }

  /* 회전·불투명도를 적용한 레이어 좌표계로 들어간다 */
  function enter(ctx, L, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    if (L.rotation) ctx.rotate(L.rotation * Math.PI / 180);
    ctx.globalAlpha = typeof L.opacity === 'number' ? L.opacity : 1;
  }

  /* ---------- 문구 ---------- */
  function drawTextLayer(ctx, L, W, H) {
    if (L.fontFamily && E.isBuiltinFont(L.fontFamily) && !E.isFontLoaded(L.fontFamily)) E.loadFont(L.fontFamily); // 다 불러오면 다시 그린다
    let px = L.fontSize * W;
    const boxW = L.width * W;
    ctx.font = E.fontString(L, px);
    let lines;
    if (L.autoFit?.enabled) {
      let measuredPx = px;
      const fitted = E.fitText(L.content, {
        width: boxW,
        maxLines: L.autoFit.maxLines,
        maxSize: px,
        minSize: L.autoFit.minSize * W
      }, (str, size) => {
        if (size !== measuredPx) {
          ctx.font = E.fontString(L, size);
          measuredPx = size;
        }
        return ctx.measureText(str).width;
      });
      px = fitted.fontSize;
      lines = fitted.lines;
      ctx.font = E.fontString(L, px);
    } else {
      lines = E.wrapText(ctx, L.content, boxW);
    }
    const lh = px * (L.lineHeight || 1.3);
    const totalH = lines.length * lh;
    const cx = L.x * W, cy = L.y * H;
    const ax = L.align === 'left' ? -boxW / 2 : (L.align === 'right' ? boxW / 2 : 0);

    let widest = 0;
    for (const ln of lines) widest = Math.max(widest, ctx.measureText(ln).width);
    const isEmpty = L.content.trim() === '';

    // 글 배경 박스: 실제 글자 폭에 맞춰 정렬 방향을 따라간다
    const bx = L.box && L.box.enabled && !isEmpty ? L.box : null;
    const pad = bx ? bx.padding * W : 0;
    const textLeft = L.align === 'left' ? -boxW / 2 : (L.align === 'right' ? boxW / 2 - widest : -widest / 2);
    const boxRect = bx ? { x: textLeft - pad, y: -totalH / 2 - pad, w: widest + pad * 2, h: totalH + pad * 2 } : null;

    if (!isEmpty && !L.hidden) {
      enter(ctx, L, cx, cy);
      if (boxRect) {
        ctx.save();
        ctx.globalAlpha *= bx.opacity;
        ctx.fillStyle = bx.color;
        roundRect(ctx, boxRect.x, boxRect.y, boxRect.w, boxRect.h, Math.min(bx.radius * W, boxRect.h / 2, boxRect.w / 2));
        ctx.fill();
        ctx.restore();
      }

      ctx.textAlign = L.align;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      const sh = L.shadow && L.shadow.enabled;
      const st = L.stroke && L.stroke.enabled;
      const setShadow = (on) => {
        ctx.shadowColor = on ? L.shadow.color : 'transparent';
        ctx.shadowBlur = on ? L.shadow.blur * W : 0;
        ctx.shadowOffsetX = on ? L.shadow.x * W : 0;
        ctx.shadowOffsetY = on ? L.shadow.y * W : 0;
      };

      lines.forEach((ln, i) => {
        const y = -totalH / 2 + lh * (i + 0.5);
        if (st) {
          setShadow(sh);
          ctx.strokeStyle = L.stroke.color;
          ctx.lineWidth = L.stroke.width * W * 2;
          ctx.strokeText(ln, ax, y);
          setShadow(false);
        } else {
          setShadow(sh);
        }
        ctx.fillStyle = L.color;
        ctx.fillText(ln, ax, y);
      });
      ctx.restore();
    }

    const left = Math.min(-boxW / 2, boxRect ? boxRect.x : Infinity);
    const right = Math.max(boxW / 2, boxRect ? boxRect.x + boxRect.w : -Infinity);
    const half = totalH / 2 + pad;
    const info = makeInfo(L, cx, cy, { l: left, r: right, t: -half, b: half }, W, H, { lines: lines, lineCount: lines.length, empty: isEmpty, widest: widest, boxWidth: boxW });
    // 넘침: 글자가 글상자보다 넓거나, 글상자가 화면 밖으로 나갈 때
    const textInfo = makeInfo(L, cx, cy, { l: -boxW / 2, r: boxW / 2, t: -totalH / 2, b: totalH / 2 }, W, H);
    info.overflow = !isEmpty && (widest > boxW + 0.5 || textInfo.overflow);
    return info;
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, r);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  /* ---------- 스티커 ---------- */
  function drawStickerLayer(ctx, L, W, H) {
    const px = L.size * W;
    ctx.font = px.toFixed(2) + 'px ' + E.EMOJI_CSS;
    const m = ctx.measureText(L.char);
    const w = Math.max(m.width, px * 0.5);
    const h = px * 1.15;
    const cx = L.x * W, cy = L.y * H;
    if (!L.hidden) {
      enter(ctx, L, cx, cy);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(L.char, 0, 0);
      ctx.restore();
    }
    return makeInfo(L, cx, cy, { l: -w / 2, r: w / 2, t: -h / 2, b: h / 2 }, W, H, { lines: [L.char] });
  }

  /* ---------- 이미지 레이어 ---------- */
  function drawImageLayer(ctx, L, W, H) {
    const a = E.assets.get(L.assetId);
    const w = L.width * W;
    const h = a ? w * a.height / a.width : w * 0.75;
    const cx = L.x * W, cy = L.y * H;
    if (a && !L.hidden) {
      enter(ctx, L, cx, cy);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(a.el, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    return makeInfo(L, cx, cy, { l: -w / 2, r: w / 2, t: -h / 2, b: h / 2 }, W, H, { missing: !a });
  }

  /* ---------- 그리기 레이어 ----------
   * 점 좌표는 레이어 중심 기준, 캔버스 폭(W)에 대한 비율. 그래서 비율을 바꿔도 그림이 찌그러지지 않는다. */
  E.strokePath = function (ctx, pts, W) {
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.moveTo(pts[0][0] * W, pts[0][1] * W);
      ctx.lineTo(pts[0][0] * W + 0.01, pts[0][1] * W);
      return;
    }
    ctx.moveTo(pts[0][0] * W, pts[0][1] * W);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0] * W, pts[i][1] * W, mx * W, my * W);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * W, last[1] * W);
  };

  function drawDrawingLayer(ctx, L, W, H) {
    const cx = L.x * W, cy = L.y * H;
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const s of L.strokes) {
      const hw = s.width / 2;
      for (const p of s.points) {
        l = Math.min(l, p[0] - hw); r = Math.max(r, p[0] + hw);
        t = Math.min(t, p[1] - hw); b = Math.max(b, p[1] + hw);
      }
    }
    const empty = !isFinite(l);
    if (!empty && !L.hidden) {
      enter(ctx, L, cx, cy);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const s of L.strokes) {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width * W;
        E.strokePath(ctx, s.points, W);
        ctx.stroke();
      }
      ctx.restore();
    }
    const local = empty ? { l: -20, r: 20, t: -20, b: 20 } : { l: l * W, r: r * W, t: t * W, b: b * W };
    return makeInfo(L, cx, cy, local, W, H, { empty: empty });
  }

  const DRAW = { text: drawTextLayer, sticker: drawStickerLayer, image: drawImageLayer, drawing: drawDrawingLayer };

  /* state = { design, image, crop } → 레이어별 배치 정보 목록 */
  E.render = function (canvas, state) {
    const R = E.RATIOS[state.design.ratio] || E.RATIOS['4:5'];
    if (canvas.width !== R.w) canvas.width = R.w;
    if (canvas.height !== R.h) canvas.height = R.h;
    const ctx = canvas.getContext('2d');
    const W = R.w, H = R.h;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = state.design.background || '#000000';
    ctx.fillRect(0, 0, W, H);
    if (state.image) ctx.drawImage(backgroundLayer(state, W, H), 0, 0);
    drawOverlay(ctx, W, H, state.design.overlay);
    ctx.restore();

    const info = [];
    for (const L of state.design.layers) {
      const fn = DRAW[L.type];
      if (fn) info.push(fn(ctx, L, W, H));
    }
    return info;
  };

  /* 자르기 화면: 원본 전체를 긴 변 1080px로 보여준다 (보정·문구 없이) */
  E.renderCropView = function (canvas, img) {
    const k = 1080 / Math.max(img.width, img.height);
    const cw = Math.max(1, Math.round(img.width * k));
    const ch = Math.max(1, Math.round(img.height * k));
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#2a2a30';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.el, 0, 0, cw, ch);
  };

  /* 저장 직전: 사용 중인 글꼴을 모두 불러올 때까지 기다린다 */
  E.ensureFonts = async function (design) {
    await E.loadDesignFonts(design);
    if (!document.fonts) return;
    const jobs = [];
    for (const L of design.layers) {
      if (L.type !== 'text' || !L.content) continue;
      jobs.push(document.fonts.load(E.fontString(L, 40), L.content).catch(() => null));
    }
    await Promise.all(jobs);
    await document.fonts.ready;
  };
})(window.Eonda);
