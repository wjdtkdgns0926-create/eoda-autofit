/* 얹다 — 템플릿 JSON 검증과 정리
 * validateImport는 파일 전체를 검사하고, 하나라도 틀리면 아무것도 저장하지 않는다.
 * normalize* 함수는 알려진 항목만 새 객체로 옮겨 담아, 모르는 값이 섞여 들어오지 않게 한다.
 */
(function (E) {
  'use strict';

  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const num = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  const str = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max;

  const LIMITS = {
    templates: 200, layers: 30, content: 2000, name: 60, id: 100,
    strokes: 500, points: 20000
  };
  E.SCHEMA_LIMITS = LIMITS;

  function need(o, key, path, errs) {
    if (!(key in o)) { errs.push(path + ': 필수 항목 "' + key + '"이(가) 없어요.'); return false; }
    return true;
  }

  function checkOptObj(o, key, path, errs, fields) {
    if (!(key in o)) return;
    const v = o[key];
    if (!E.isObj(v)) { errs.push(path + '.' + key + ': 객체여야 해요.'); return; }
    for (const f in fields) {
      if (!(f in v)) { errs.push(path + '.' + key + ': 필수 항목 "' + f + '"이(가) 없어요.'); continue; }
      if (!fields[f](v[f])) errs.push(path + '.' + key + '.' + f + ': 값이 올바르지 않아요.');
    }
  }

  function validateTextLayer(L, p, errs) {
    const rules = {
      content: (v) => typeof v === 'string' && v.length <= LIMITS.content,
      x: (v) => num(v, 0, 1),
      y: (v) => num(v, 0, 1),
      width: (v) => num(v, 0.05, 1),
      fontSize: (v) => num(v, 0.01, 0.4),
      color: (v) => typeof v === 'string' && E.HEX.test(v),
      align: (v) => E.ALIGNS.includes(v)
    };
    for (const k in rules) {
      if (!need(L, k, p, errs)) continue;
      if (!rules[k](L[k])) errs.push(p + '.' + k + ': 값이 올바르지 않아요 (' + JSON.stringify(L[k]).slice(0, 40) + ').');
    }
    const opt = {
      fontFamily: (v) => E.isValidFontName(v),
      fontWeight: (v) => num(v, 100, 900),
      lineHeight: (v) => num(v, 0.8, 3),
      rotation: (v) => num(v, -180, 180),
      opacity: (v) => num(v, 0, 1),
      hidden: (v) => typeof v === 'boolean'
    };
    for (const k in opt) {
      if (k in L && !opt[k](L[k])) errs.push(p + '.' + k + ': 값이 올바르지 않아요.');
    }
    const color = (v) => typeof v === 'string' && E.HEX.test(v);
    const bool = (v) => typeof v === 'boolean';
    checkOptObj(L, 'autoFit', p, errs, {
      enabled: bool, maxLines: (v) => Number.isSafeInteger(v) && v >= 1, minSize: (v) => num(v, 0.01, 0.4)
    });
    checkOptObj(L, 'stroke', p, errs, { enabled: bool, color: color, width: (v) => num(v, 0, 0.05) });
    checkOptObj(L, 'shadow', p, errs, { enabled: bool, color: color, blur: (v) => num(v, 0, 0.1), x: (v) => num(v, -0.1, 0.1), y: (v) => num(v, -0.1, 0.1) });
    checkOptObj(L, 'box', p, errs, { enabled: bool, color: color, opacity: (v) => num(v, 0, 1), padding: (v) => num(v, 0, 0.1), radius: (v) => num(v, 0, 0.1) });
  }

  function validateStickerLayer(L, p, errs) {
    const rules = {
      char: (v) => typeof v === 'string' && v.length >= 1 && v.length <= 16 && v.trim() !== '' && E.graphemes(v).length <= 3,
      x: (v) => num(v, 0, 1),
      y: (v) => num(v, 0, 1),
      size: (v) => num(v, 0.02, 0.6)
    };
    for (const k in rules) {
      if (!need(L, k, p, errs)) continue;
      if (!rules[k](L[k])) errs.push(p + '.' + k + ': 값이 올바르지 않아요 (' + JSON.stringify(L[k]).slice(0, 40) + ').');
    }
    commonOpt(L, p, errs);
  }

  function commonOpt(L, p, errs) {
    if ('rotation' in L && !num(L.rotation, -180, 180)) errs.push(p + '.rotation: 값이 올바르지 않아요.');
    if ('opacity' in L && !num(L.opacity, 0, 1)) errs.push(p + '.opacity: 값이 올바르지 않아요.');
    if ('hidden' in L && typeof L.hidden !== 'boolean') errs.push(p + '.hidden: 값이 올바르지 않아요.');
  }

  function validateDrawingLayer(L, p, errs, count) {
    for (const k of ['x', 'y']) {
      if (need(L, k, p, errs) && !num(L[k], 0, 1)) errs.push(p + '.' + k + ': 값이 올바르지 않아요.');
    }
    commonOpt(L, p, errs);
    if (!need(L, 'strokes', p, errs)) return;
    if (!Array.isArray(L.strokes)) { errs.push(p + '.strokes: 배열이어야 해요.'); return; }
    if (L.strokes.length > LIMITS.strokes) { errs.push(p + '.strokes: 획은 최대 ' + LIMITS.strokes + '개예요.'); return; }
    L.strokes.forEach((st, i) => {
      const sp = p + '.strokes[' + i + ']';
      if (!E.isObj(st)) { errs.push(sp + ': 객체여야 해요.'); return; }
      if (!(typeof st.color === 'string' && E.HEX.test(st.color))) errs.push(sp + '.color: #RRGGBB 색상이어야 해요.');
      if (!num(st.width, 0.0005, 0.2)) errs.push(sp + '.width: 값이 올바르지 않아요.');
      if (!Array.isArray(st.points) || st.points.length === 0) { errs.push(sp + '.points: 점이 1개 이상 있어야 해요.'); return; }
      count.points += st.points.length;
      if (count.points > LIMITS.points) { errs.push(sp + '.points: 전체 점은 최대 ' + LIMITS.points + '개예요.'); return; }
      if (!st.points.every((pt) => Array.isArray(pt) && pt.length === 2 && num(pt[0], -3, 3) && num(pt[1], -3, 3))) {
        errs.push(sp + '.points: [x, y] 숫자 쌍이어야 해요.');
      }
    });
  }

  function validateTemplate(t, p, errs) {
    if (!E.isObj(t)) { errs.push(p + ': 템플릿은 객체여야 해요.'); return; }
    if (need(t, 'id', p, errs) && !str(t.id, 1, LIMITS.id)) errs.push(p + '.id: 1~' + LIMITS.id + '자 문자열이어야 해요.');
    if (need(t, 'name', p, errs) && !(str(t.name, 1, LIMITS.name) && t.name.trim() !== '')) errs.push(p + '.name: 1~' + LIMITS.name + '자 이름이어야 해요.');
    if (need(t, 'ratio', p, errs) && !own(E.RATIOS, t.ratio)) errs.push(p + '.ratio: 1:1, 4:5, 9:16 중 하나여야 해요.');
    if ('background' in t && !(typeof t.background === 'string' && E.HEX.test(t.background))) errs.push(p + '.background: #RRGGBB 색상이어야 해요.');
    checkOptObj(t, 'adjust', p, errs, {
      brightness: (v) => num(v, -1, 1), contrast: (v) => num(v, -1, 1),
      saturation: (v) => num(v, -1, 1), grayscale: (v) => typeof v === 'boolean'
    });
    checkOptObj(t, 'overlay', p, errs, {
      type: (v) => E.OVERLAYS.includes(v), color: (v) => typeof v === 'string' && E.HEX.test(v), opacity: (v) => num(v, 0, 1)
    });
    if (!need(t, 'layers', p, errs)) return;
    if (!Array.isArray(t.layers)) { errs.push(p + '.layers: 배열이어야 해요.'); return; }
    if (t.layers.length > LIMITS.layers) errs.push(p + '.layers: 레이어는 최대 ' + LIMITS.layers + '개예요.');
    const seen = new Set();
    const count = { points: 0 };
    t.layers.forEach((L, i) => {
      const lp = p + '.layers[' + i + ']';
      if (!E.isObj(L)) { errs.push(lp + ': 객체여야 해요.'); return; }
      if (need(L, 'id', lp, errs)) {
        if (!str(L.id, 1, LIMITS.id)) errs.push(lp + '.id: 문자열이어야 해요.');
        else if (seen.has(L.id)) errs.push(lp + '.id: 같은 템플릿 안에서 ID가 중복돼요.');
        seen.add(L.id);
      }
      if (!need(L, 'type', lp, errs)) return;
      if (L.type === 'text') validateTextLayer(L, lp, errs);
      else if (L.type === 'sticker') validateStickerLayer(L, lp, errs);
      else if (L.type === 'drawing') validateDrawingLayer(L, lp, errs, count);
      else if (L.type === 'image') errs.push(lp + '.type: 이미지 레이어는 템플릿에 넣을 수 없어요 (이미지는 저장하지 않아요).');
      else errs.push(lp + '.type: 지원하지 않는 레이어 종류예요 (' + String(L.type).slice(0, 20) + ').');
    });
  }

  E.validateTemplate = function (t) {
    const errs = [];
    validateTemplate(t, '템플릿', errs);
    return errs;
  };

  E.validateImport = function (data) {
    const errs = [];
    if (!E.isObj(data)) return ['최상위 값은 { "version": 1, "templates": [...] } 형태의 객체여야 해요.'];
    if (!('version' in data)) errs.push('필수 항목 "version"이(가) 없어요.');
    else if (data.version !== 1) errs.push('version은 1이어야 해요 (현재 ' + JSON.stringify(data.version) + ').');
    if (!('templates' in data)) { errs.push('필수 항목 "templates"이(가) 없어요.'); return errs; }
    if (!Array.isArray(data.templates)) { errs.push('"templates"는 배열이어야 해요.'); return errs; }
    if (data.templates.length === 0) errs.push('"templates"가 비어 있어요.');
    if (data.templates.length > LIMITS.templates) errs.push('템플릿은 한 번에 최대 ' + LIMITS.templates + '개까지 가져올 수 있어요.');
    const ids = new Set();
    data.templates.forEach((t, i) => {
      validateTemplate(t, 'templates[' + i + ']', errs);
      if (E.isObj(t) && typeof t.id === 'string') {
        if (ids.has(t.id)) errs.push('templates[' + i + '].id: 파일 안에서 ID가 중복돼요.');
        ids.add(t.id);
      }
    });
    return errs;
  };

  /* ---------- 정리(알려진 항목만 복사, 빠진 선택 항목은 기본값) ---------- */
  E.normalizeLayer = function (L) {
    const common = {
      rotation: 'rotation' in L ? L.rotation : 0,
      opacity: 'opacity' in L ? L.opacity : 1,
      hidden: 'hidden' in L ? L.hidden : false
    };
    if (L.type === 'sticker') {
      return Object.assign({ id: L.id, type: 'sticker', char: L.char, x: L.x, y: L.y, size: L.size }, common);
    }
    if (L.type === 'drawing') {
      return Object.assign({
        id: L.id, type: 'drawing', x: L.x, y: L.y,
        strokes: L.strokes.map((st) => ({ color: st.color, width: st.width, points: st.points.map((pt) => [pt[0], pt[1]]) }))
      }, common);
    }
    if (L.type === 'image') {
      return Object.assign({ id: L.id, type: 'image', assetId: L.assetId, x: L.x, y: L.y, width: L.width }, common);
    }
    const d = E.createTextLayer();
    const out = {
      id: L.id, type: 'text', content: L.content, x: L.x, y: L.y, width: L.width,
      fontSize: L.fontSize, color: L.color, align: L.align,
      autoFit: L.autoFit ? { enabled: L.autoFit.enabled, maxLines: L.autoFit.maxLines, minSize: L.autoFit.minSize } : d.autoFit,
      fontFamily: 'fontFamily' in L ? L.fontFamily : d.fontFamily,
      fontWeight: 'fontWeight' in L ? L.fontWeight : d.fontWeight,
      lineHeight: 'lineHeight' in L ? L.lineHeight : d.lineHeight,
      rotation: common.rotation,
      opacity: common.opacity,
      hidden: common.hidden,
      stroke: L.stroke ? { enabled: L.stroke.enabled, color: L.stroke.color, width: L.stroke.width } : d.stroke,
      shadow: L.shadow ? { enabled: L.shadow.enabled, color: L.shadow.color, blur: L.shadow.blur, x: L.shadow.x, y: L.shadow.y } : d.shadow,
      box: L.box ? { enabled: L.box.enabled, color: L.box.color, opacity: L.box.opacity, padding: L.box.padding, radius: L.box.radius } : d.box
    };
    return out;
  };

  E.normalizeTemplate = function (t) {
    const now = new Date().toISOString();
    return {
      id: t.id,
      name: t.name.trim(),
      ratio: t.ratio,
      background: t.background || '#1c1c1f',
      adjust: t.adjust ? { brightness: t.adjust.brightness, contrast: t.adjust.contrast, saturation: t.adjust.saturation, grayscale: t.adjust.grayscale } : E.defaultAdjust(),
      overlay: t.overlay ? { type: t.overlay.type, color: t.overlay.color, opacity: t.overlay.opacity } : E.defaultOverlay(),
      layers: t.layers.map(E.normalizeLayer),
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : now,
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : now
    };
  };
})(window.Eonda);
