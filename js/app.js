/* 얹다 — 화면 연결 */
(function (E) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const wrap = $('canvasWrap');
  const PX = 1080; // 화면 표시용 기준 폭(px). 모든 출력 비율의 가로 폭과 같다

  const S = {
    design: E.createDesign(),
    image: null,       // 배경 이미지 (E.assets 안의 항목)
    selectedId: null,
    activeTplId: null,
    crop: null,        // 자르기 영역 (이미지마다 다르므로 템플릿에는 넣지 않음)
    pen: false,        // 펜 모드
    penColor: '#ff7a45',
    penWidth: 12,      // 출력 기준 px
    lastInfo: []
  };
  E.state = S; // 디버깅·자동 검사용

  /* ---------- 렌더 ---------- */
  let rafId = 0;
  function renderNow() {
    cancelAnimationFrame(rafId);
    rafId = 0;
    if (E.Crop && E.Crop.active) return; // 자르기 중에는 자르기 화면을 유지
    S.lastInfo = E.render(canvas, S);
    updateWarnings();
    updateMeta();
    updateCropStatus();
    updateSelectionBox();
    E.History.touch(); // 조작이 멈추면 되돌리기 단계로 기록
  }
  function scheduleRender() {
    if (!rafId) rafId = requestAnimationFrame(renderNow);
  }
  E.renderNow = renderNow;

  /* ---------- 되돌리기 ---------- */
  function snapshot() {
    return { design: S.design, imageId: S.image ? S.image.id : null, crop: S.crop };
  }
  function restore(sn) {
    S.design = sn.design;
    S.image = sn.imageId ? (E.assets.get(sn.imageId) || null) : null;
    S.crop = sn.crop || null;
    if (!S.design.layers.some((l) => l.id === S.selectedId)) S.selectedId = null;
    syncControls();
    renderLayerList();
    renderNow();
  }
  function updateHistoryButtons() {
    const c = E.History.counts();
    $('btnUndo').disabled = !c.undo;
    $('btnRedo').disabled = !c.redo;
    $('undoCount').textContent = c.undo;
    $('redoCount').textContent = c.redo;
    $('btnUndo').title = '되돌리기 (Ctrl+Z) · ' + c.undo + '번 가능 (최대 ' + E.HISTORY_LIMIT + '번)';
    $('btnRedo').title = '다시 실행 (Ctrl+Shift+Z) · ' + c.redo + '번 가능';
  }
  function doUndo() {
    if (E.Crop.active) return;
    if (!E.History.undo()) E.toast('더 되돌릴 작업이 없어요. (최대 ' + E.HISTORY_LIMIT + '번)', 'warn');
  }
  function doRedo() {
    if (E.Crop.active) return;
    if (!E.History.redo()) E.toast('다시 실행할 작업이 없어요.', 'warn');
  }

  /* ---------- 선택 ---------- */
  function selected() {
    const L = S.design.layers.find((l) => l.id === S.selectedId);
    if (L) return L;
    const first = S.design.layers[S.design.layers.length - 1] || null; // 가장 앞 레이어
    S.selectedId = first ? first.id : null;
    return first;
  }

  function select(id) {
    S.selectedId = id;
    syncControls();
    renderLayerList();
    updateWarnings();
    updateSelectionBox();
  }

  function infoOf(id) { return S.lastInfo.find((i) => i.id === id); }

  function updateWarnings() {
    const L = selected();
    const info = L && infoOf(L.id);
    E.setStatus('stkWarn', '');
    if (!info) return E.setStatus('textWarn', '');
    if (L.type === 'sticker') {
      E.setStatus('textWarn', '');
      return E.setStatus('stkWarn', info.overflow ? '스티커 일부가 이미지 밖으로 나가 잘려요.' : '', 'warn');
    }
    if (L.type !== 'text') return E.setStatus('textWarn', '');
    if (info.empty) E.setStatus('textWarn', '문구가 비어 있어요. 이미지에는 글자가 그려지지 않아요.', 'warn');
    else if (info.overflow) E.setStatus('textWarn', '문구가 글상자나 이미지 밖으로 넘쳐요(' + info.lineCount + '줄). 글자 크기·위치·폭을 조정하세요.', 'warn');
    else E.setStatus('textWarn', '');
  }

  function updateMeta() {
    const R = E.RATIOS[S.design.ratio];
    let s = R.label + ' · 출력 ' + R.w + '×' + R.h + 'px';
    if (S.image) s += ' · ' + S.image.name + ' (' + S.image.width + '×' + S.image.height + ')';
    if (S.image && S.crop) s += ' · 자르기 ' + Math.round(S.crop.w * S.image.width) + '×' + Math.round(S.crop.h * S.image.height);
    if (S.pen) s += ' · ✎ 펜 켜짐 (Esc로 끄기)';
    $('stageMeta').textContent = s;
    $('dropHint').hidden = !!S.image || S.design.layers.some((l) => l.type === 'image') || S.pen;
  }

  function updateCropStatus() {
    if (!S.image || !S.crop) return E.setStatus('cropStatus', '');
    const mis = E.cropMismatch(S.image, S.crop, S.design.ratio);
    E.setStatus('cropStatus', '자르기 적용됨 (원본의 ' + Math.round(S.crop.w * 100) + '% × ' + Math.round(S.crop.h * 100) + '%)' +
      (mis ? ' · 자른 영역 비율이 출력 비율과 달라 가장자리가 조금 더 잘려요.' : ''), mis ? 'warn' : 'ok');
  }

  /* 캔버스 위 점선 테두리(DOM). 레이어와 같이 회전한다. 캔버스에 그리지 않으므로 저장 파일에는 남지 않는다 */
  function updateSelectionBox() {
    const box = $('selBox');
    const L = selected();
    const info = L && infoOf(L.id);
    if (!info || L.hidden || (E.Crop && E.Crop.active)) { box.hidden = true; return; }
    const k = canvas.clientWidth / canvas.width;
    const lo = info.local, m = 4;
    const t = info.rot * Math.PI / 180;
    const lcx = (lo.l + lo.r) / 2, lcy = (lo.t + lo.b) / 2;
    const ccx = info.cx + lcx * Math.cos(t) - lcy * Math.sin(t);
    const ccy = info.cy + lcx * Math.sin(t) + lcy * Math.cos(t);
    const w = (lo.r - lo.l) * k + m * 2, h = (lo.b - lo.t) * k + m * 2;
    box.style.width = w + 'px';
    box.style.height = h + 'px';
    box.style.left = (ccx * k - w / 2) + 'px';
    box.style.top = (ccy * k - h / 2) + 'px';
    box.style.transform = info.rot ? 'rotate(' + info.rot + 'deg)' : '';
    $('rotHandle').hidden = S.pen;
    box.hidden = false;
  }

  /* ---------- 레이어 목록 ---------- */
  const KIND = { text: 'T', image: '🖼', drawing: '✎' };

  function renderLayerList() {
    const ul = $('layerList');
    ul.textContent = '';
    const layers = S.design.layers;
    const cur = selected();
    for (let i = layers.length - 1; i >= 0; i--) {
      const L = layers[i];
      const li = document.createElement('li');
      li.className = 'layer-item' + (L.hidden ? ' is-hidden' : '');
      li.dataset.id = L.id;
      li.tabIndex = 0;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(!!cur && cur.id === L.id));
      const kind = document.createElement('span');
      kind.className = 'kind' + (L.type === 'sticker' ? ' emoji' : '') + (L.type === 'image' ? ' img' : '');
      kind.textContent = L.type === 'sticker' ? L.char : KIND[L.type];
      const label = document.createElement('span');
      label.className = 'label' + (L.type === 'text' && L.content.trim() === '' ? ' empty' : '');
      label.textContent = L.type === 'sticker' ? '스티커' : E.layerLabel(L);
      const eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'eye';
      eye.textContent = L.hidden ? '숨김' : '보임';
      eye.title = L.hidden ? '보이기 (H)' : '숨기기 (H)';
      eye.setAttribute('aria-label', (L.hidden ? '보이기: ' : '숨기기: ') + label.textContent);
      eye.addEventListener('click', (e) => { e.stopPropagation(); toggleHidden(L.id); });
      li.append(kind, label, eye);
      li.addEventListener('click', () => select(L.id));
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(L.id); } });
      ul.appendChild(li);
    }
    if (!layers.length) {
      const li = document.createElement('li');
      li.className = 'tpl-empty';
      li.textContent = '레이어가 없어요. 위 버튼으로 추가하세요.';
      ul.appendChild(li);
    }
    const full = layers.length >= E.MAX_LAYERS;
    $('layerCount').textContent = layers.length + ' / ' + E.MAX_LAYERS;
    ['btnAddText', 'btnAddSticker', 'btnAddImage'].forEach((id) => { $(id).disabled = full; });
    $('btnDupLayer').disabled = !cur || full;
    $('btnDelLayer').disabled = !cur;
    const idx = cur ? layers.indexOf(cur) : -1;
    document.querySelectorAll('[data-order]').forEach((b) => {
      const up = b.dataset.order === 'up' || b.dataset.order === 'top';
      b.disabled = !cur || (up ? idx === layers.length - 1 : idx === 0);
    });
  }

  function canAdd() {
    if (S.design.layers.length < E.MAX_LAYERS) return true;
    E.toast('레이어는 최대 ' + E.MAX_LAYERS + '개까지예요.', 'warn');
    return false;
  }

  function pushLayer(L) {
    S.design.layers.push(L);
    select(L.id);
    renderNow();
  }

  function addText() {
    if (!canAdd()) return;
    const n = S.design.layers.filter((l) => l.type === 'text').length;
    pushLayer(E.createTextLayer({ content: '새 문구 ' + (n + 1), y: E.clamp(0.5 + (n % 5) * 0.06 - 0.12, 0.08, 0.92), fontSize: 0.06 }));
    $('txtContent').focus();
    $('txtContent').select();
  }

  function addSticker(ch) {
    if (!canAdd()) return;
    const n = S.design.layers.filter((l) => l.type === 'sticker').length;
    pushLayer(E.createStickerLayer({ char: ch || E.STICKERS[n % E.STICKERS.length], x: E.clamp(0.82 - (n % 4) * 0.12, 0.1, 0.9), y: E.clamp(0.16 + Math.floor(n / 4) * 0.12, 0.1, 0.9) }));
  }

  function addImageLayer(asset) {
    if (!canAdd()) return;
    const R = E.RATIOS[S.design.ratio];
    // 화면의 절반 폭, 세로로 긴 사진은 높이가 60%를 넘지 않게
    const width = Math.min(0.5, 0.6 * (R.h / R.w) * (asset.width / asset.height));
    const n = S.design.layers.filter((l) => l.type === 'image').length;
    pushLayer(E.createImageLayer(asset, { width: Math.max(0.05, width), x: E.clamp(0.5 + (n % 3) * 0.05, 0, 1), y: E.clamp(0.45 + (n % 3) * 0.05, 0, 1) }));
  }

  function duplicateLayer() {
    const L = selected();
    if (!L || !canAdd()) return;
    const copy = E.clone(L);
    copy.id = E.uuid();
    copy.x = E.clamp(L.x + 0.03, 0, 1);
    copy.y = E.clamp(L.y + 0.03, 0, 1);
    const idx = S.design.layers.indexOf(L);
    S.design.layers.splice(idx + 1, 0, copy);
    select(copy.id);
    renderNow();
  }

  function deleteLayer() {
    const L = selected();
    if (!L) return;
    const idx = S.design.layers.indexOf(L);
    S.design.layers.splice(idx, 1);
    const next = S.design.layers[Math.min(idx, S.design.layers.length - 1)];
    select(next ? next.id : null);
    renderNow();
    E.toast('레이어를 삭제했어요: ' + E.layerLabel(L) + ' (Ctrl+Z로 되돌리기)', 'ok');
  }

  /* 순서: 배열 뒤쪽일수록 앞에 그려진다 */
  function moveLayer(dir) {
    const L = selected();
    if (!L) return;
    const a = S.design.layers;
    const i = a.indexOf(L);
    const j = dir === 'top' ? a.length - 1 : dir === 'bottom' ? 0 : dir === 'up' ? Math.min(a.length - 1, i + 1) : Math.max(0, i - 1);
    if (i === j) return;
    a.splice(i, 1);
    a.splice(j, 0, L);
    renderLayerList();
    renderNow();
  }

  function toggleHidden(id) {
    const L = S.design.layers.find((l) => l.id === (id || S.selectedId));
    if (!L) return;
    L.hidden = !L.hidden;
    renderLayerList();
    syncControls();
    renderNow();
  }

  /* ---------- 컨트롤 ↔ 상태 ---------- */
  function pct(v) { return (Math.round(v * 1000) / 10) + '%'; }
  function px(v) { return (Math.round(v * PX * 10) / 10) + 'px'; }
  function setVal(id, v) { const el = $(id); if (document.activeElement !== el || el.type !== 'range') el.value = v; }

  function syncControls() {
    document.querySelectorAll('[data-ratio]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.ratio === S.design.ratio)));
    $('bgColor').value = S.design.background;
    syncImageControls();
    syncPen();

    const L = selected();
    const type = L ? L.type : 'text';
    $('textCard').hidden = type !== 'text';
    $('stickerCard').hidden = type !== 'sticker';
    $('imageLayerCard').hidden = type !== 'image';
    $('drawCard').hidden = type !== 'drawing' && !S.pen;
    $('commonCard').hidden = !L;
    if (L) syncCommon(L);
    if (type === 'sticker') return syncSticker(L);
    if (type === 'image') return syncImageLayer(L);
    if (type === 'drawing') return;

    $('textFields').disabled = !L;
    $('noLayerHint').textContent = L ? '' : '편집할 레이어가 없어요. 왼쪽 버튼으로 문구·스티커·이미지를 추가하세요.';
    $('noLayerHint').className = 'status' + (L ? '' : ' warn');
    $('selName').textContent = L ? '· ' + E.layerLabel(L) : '';
    if (!L) return;

    document.querySelectorAll('[data-align]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.align === L.align)));
    if ($('txtContent').value !== L.content) $('txtContent').value = L.content;
    $('txtColor').value = L.color;
    syncFontSelect(L.fontFamily);
    const builtin = E.isBuiltinFont(L.fontFamily);
    const variable = !builtin || E.FONTS[L.fontFamily].variable;
    $('selWeight').disabled = !variable;
    $('selWeight').title = variable ? '' : '이 글꼴은 굵기가 하나뿐이에요.';
    $('selWeight').value = String(E.WEIGHTS.reduce((a, w) => (Math.abs(w - L.fontWeight) < Math.abs(a - L.fontWeight) ? w : a), 800));
    setVal('rngSize', (L.fontSize * 100).toFixed(1));
    setVal('rngX', (L.x * 100).toFixed(1));
    setVal('rngY', (L.y * 100).toFixed(1));
    setVal('rngW', Math.round(L.width * 100));
    setVal('rngLH', L.lineHeight);
    $('outSize').textContent = Math.round(L.fontSize * PX) + 'px';
    $('outX').textContent = pct(L.x);
    $('outY').textContent = pct(L.y);
    $('outW').textContent = pct(L.width);
    $('outLH').textContent = (+L.lineHeight).toFixed(2);

    $('chkAutoFit').checked = L.autoFit.enabled;
    $('numAutoFitLines').disabled = !L.autoFit.enabled;
    setVal('numAutoFitLines', L.autoFit.maxLines);

    $('chkStroke').checked = L.stroke.enabled;
    $('strokeColor').value = L.stroke.color;
    setVal('rngStroke', +(L.stroke.width * PX).toFixed(1));
    $('outStroke').textContent = px(L.stroke.width);

    $('chkShadow').checked = L.shadow.enabled;
    $('shadowColor').value = L.shadow.color;
    setVal('rngBlur', Math.round(L.shadow.blur * PX));
    setVal('rngDist', Math.round(Math.hypot(L.shadow.x, L.shadow.y) * PX));
    $('outBlur').textContent = px(L.shadow.blur);
    $('outDist').textContent = px(Math.hypot(L.shadow.x, L.shadow.y));

    $('chkBox').checked = L.box.enabled;
    $('boxColor').value = L.box.color;
    setVal('rngBoxOp', Math.round(L.box.opacity * 100));
    setVal('rngBoxPad', Math.round(L.box.padding * PX));
    setVal('rngBoxRad', Math.round(L.box.radius * PX));
    $('outBoxOp').textContent = Math.round(L.box.opacity * 100) + '%';
    $('outBoxPad').textContent = px(L.box.padding);
    $('outBoxRad').textContent = px(L.box.radius);
  }

  function syncCommon(L) {
    $('commonName').textContent = '· ' + E.layerLabel(L);
    setVal('rngRot', Math.round(L.rotation || 0));
    $('outRot').textContent = Math.round(L.rotation || 0) + '°';
    const op = typeof L.opacity === 'number' ? L.opacity : 1;
    setVal('rngOpacity', Math.round(op * 100));
    $('outOpacity').textContent = Math.round(op * 100) + '%';
    $('btnHide').textContent = L.hidden ? '보이기' : '숨기기';
  }

  function syncSticker(L) {
    $('stkName').textContent = '· ' + L.char;
    document.querySelectorAll('#emojiGrid button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.ch === L.char)));
    if (document.activeElement !== $('stkCustom')) $('stkCustom').value = E.STICKERS.includes(L.char) ? '' : L.char;
    setVal('rngStk', (L.size * 100).toFixed(1));
    setVal('rngStkX', (L.x * 100).toFixed(1));
    setVal('rngStkY', (L.y * 100).toFixed(1));
    $('outStk').textContent = Math.round(L.size * PX) + 'px';
    $('outStkX').textContent = pct(L.x);
    $('outStkY').textContent = pct(L.y);
  }

  function syncImageLayer(L) {
    $('imgLayerName').textContent = '· ' + E.layerLabel(L);
    setVal('rngImgW', Math.round(L.width * 100));
    setVal('rngImgX', (L.x * 100).toFixed(1));
    setVal('rngImgY', (L.y * 100).toFixed(1));
    $('outImgW').textContent = Math.round(L.width * 100) + '%';
    $('outImgX').textContent = pct(L.x);
    $('outImgY').textContent = pct(L.y);
  }

  function syncImageControls() {
    const a = S.design.adjust, o = S.design.overlay;
    const sgn = (v) => (v > 0 ? '+' : '') + Math.round(v * 100);
    setVal('rngBright', Math.round(a.brightness * 100));
    setVal('rngContrast', Math.round(a.contrast * 100));
    setVal('rngSat', Math.round(a.saturation * 100));
    $('outBright').textContent = sgn(a.brightness);
    $('outContrast').textContent = sgn(a.contrast);
    $('outSat').textContent = sgn(a.saturation);
    $('chkGray').checked = a.grayscale;
    $('rngSat').disabled = a.grayscale;
    $('ovType').value = o.type;
    $('ovColor').value = o.color;
    setVal('rngOv', Math.round(o.opacity * 100));
    $('outOv').textContent = Math.round(o.opacity * 100) + '%';
    const on = [];
    if (a.brightness) on.push('밝기 ' + sgn(a.brightness));
    if (a.contrast) on.push('대비 ' + sgn(a.contrast));
    if (a.saturation && !a.grayscale) on.push('채도 ' + sgn(a.saturation));
    if (a.grayscale) on.push('흑백');
    $('adjSummary').textContent = on.length ? on.join(' · ') : '꺼짐';
    $('ovSummary').textContent = o.type === 'none' ? '꺼짐' : ({ bottom: '아래쪽', top: '위쪽', full: '전체' })[o.type] + ' ' + Math.round(o.opacity * 100) + '%';
    $('btnCrop').disabled = !S.image;
    document.querySelectorAll('.ai-btn[data-target="background"]').forEach((b) => { b.disabled = !S.image; });
  }

  function syncPen() {
    document.body.classList.toggle('pen-on', S.pen);
    $('btnPen').setAttribute('aria-pressed', String(S.pen));
    $('btnPenToggle').setAttribute('aria-pressed', String(S.pen));
    $('btnPenToggle').textContent = S.pen ? '펜 끄기 (Esc)' : '펜으로 그리기';
    $('penColor').value = S.penColor;
    setVal('rngPen', S.penWidth);
    $('outPen').textContent = S.penWidth + 'px';
    const L = selected();
    $('btnUndoStroke').disabled = !(L && L.type === 'drawing' && L.strokes.length);
  }

  /* 글꼴 선택 상자: 기본 글꼴 + 추가한 내 글꼴 (+ 이 기기에 없는 글꼴 표시) */
  function syncFontSelect(current) {
    const sel = $('selFont');
    const want = ['b:' + Object.keys(E.FONTS).join('|'), 'c:' + Array.from(E.customFonts.keys()).join('|'), 'x:' + current].join('/');
    if (sel.dataset.sig !== want) {
      sel.textContent = '';
      const g1 = document.createElement('optgroup');
      g1.label = '기본 글꼴';
      for (const name in E.FONTS) g1.appendChild(new Option(E.FONTS[name].label, name));
      sel.appendChild(g1);
      const customs = Array.from(E.customFonts.keys());
      if (current && !E.isBuiltinFont(current) && !E.customFonts.has(current)) customs.push(current);
      if (customs.length) {
        const g2 = document.createElement('optgroup');
        g2.label = '내 글꼴';
        for (const name of customs) {
          const ok = E.isFontAvailable(name);
          g2.appendChild(new Option(name + (ok ? '' : ' (이 기기에 없음)'), name));
        }
        sel.appendChild(g2);
      }
      sel.dataset.sig = want;
    }
    sel.value = current;
  }

  function edit(fn, type) {
    const L = selected();
    if (!L || (type && L.type !== type)) return;
    fn(L);
    syncControls();
    scheduleRender();
  }

  function bindRange(id, fn, type) {
    $(id).addEventListener('input', (e) => edit((L) => fn(L, +e.target.value), type === undefined ? 'text' : type));
  }
  function editDesign(fn) { fn(S.design); syncControls(); scheduleRender(); }

  function applyFont(name) {
    edit((L) => { L.fontFamily = name; if (E.isBuiltinFont(name)) E.loadFont(name); }, 'text');
  }

  function bindControls() {
    document.querySelectorAll('[data-ratio]').forEach((b) => b.addEventListener('click', () => {
      S.design.ratio = b.dataset.ratio;
      S.crop = E.cropForRatio(S.image, S.crop, S.design.ratio);
      syncControls(); renderNow();
    }));
    document.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => edit((L) => { L.align = b.dataset.align; }, 'text')));

    $('bgColor').addEventListener('input', (e) => { S.design.background = e.target.value; scheduleRender(); });
    $('txtContent').addEventListener('input', (e) => {
      // 2,000자를 넘으면 글자(그래핌) 경계에서 자르고, 잘린 사실을 화면에 남긴다 (조용히 사라지지 않게)
      const t = E.limitText(e.target.value, E.SCHEMA_LIMITS.content);
      if (t.cut) {
        const pos = e.target.selectionStart;
        e.target.value = t.text;
        e.target.setSelectionRange(Math.min(pos, t.text.length), Math.min(pos, t.text.length));
        const msg = '문구는 2,000자까지 넣을 수 있어 뒷부분 ' + t.cut.toLocaleString('ko-KR') + '자를 잘랐어요.';
        E.setStatus('textLimit', msg, 'warn');
        E.toast(msg, 'warn');
      } else if (t.text.length < E.SCHEMA_LIMITS.content) {
        E.setStatus('textLimit', '');
      }
      edit((L) => { L.content = t.text; }, 'text');
      renderLayerList();
    });
    $('txtColor').addEventListener('input', (e) => edit((L) => { L.color = e.target.value; }, 'text'));
    $('selWeight').addEventListener('change', (e) => edit((L) => { L.fontWeight = +e.target.value; }, 'text'));
    bindRange('rngSize', (L, v) => { L.fontSize = E.clamp(v / 100, 0.01, 0.4); });
    bindRange('rngX', (L, v) => { L.x = E.clamp(v / 100, 0, 1); });
    bindRange('rngY', (L, v) => { L.y = E.clamp(v / 100, 0, 1); });
    bindRange('rngW', (L, v) => { L.width = E.clamp(v / 100, 0.05, 1); });
    bindRange('rngLH', (L, v) => { L.lineHeight = E.clamp(v, 0.8, 3); });

    $('chkAutoFit').addEventListener('change', (e) => edit((L) => { L.autoFit.enabled = e.target.checked; }, 'text'));
    $('numAutoFitLines').addEventListener('change', (e) => edit((L) => {
      const value = e.target.valueAsNumber;
      if (Number.isSafeInteger(value) && value >= 1) L.autoFit.maxLines = value;
    }, 'text'));

    $('chkStroke').addEventListener('change', (e) => edit((L) => { L.stroke.enabled = e.target.checked; }, 'text'));
    $('strokeColor').addEventListener('input', (e) => edit((L) => { L.stroke.color = e.target.value; L.stroke.enabled = true; }, 'text'));
    bindRange('rngStroke', (L, v) => { L.stroke.width = E.clamp(v / PX, 0, 0.05); L.stroke.enabled = true; });

    $('chkShadow').addEventListener('change', (e) => edit((L) => { L.shadow.enabled = e.target.checked; }, 'text'));
    $('shadowColor').addEventListener('input', (e) => edit((L) => { L.shadow.color = e.target.value; L.shadow.enabled = true; }, 'text'));
    bindRange('rngBlur', (L, v) => { L.shadow.blur = E.clamp(v / PX, 0, 0.1); L.shadow.enabled = true; });
    bindRange('rngDist', (L, v) => { L.shadow.x = 0; L.shadow.y = E.clamp(v / PX, 0, 0.1); L.shadow.enabled = true; });

    $('chkBox').addEventListener('change', (e) => edit((L) => { L.box.enabled = e.target.checked; }, 'text'));
    $('boxColor').addEventListener('input', (e) => edit((L) => { L.box.color = e.target.value; L.box.enabled = true; }, 'text'));
    bindRange('rngBoxOp', (L, v) => { L.box.opacity = E.clamp(v / 100, 0, 1); L.box.enabled = true; });
    bindRange('rngBoxPad', (L, v) => { L.box.padding = E.clamp(v / PX, 0, 0.1); L.box.enabled = true; });
    bindRange('rngBoxRad', (L, v) => { L.box.radius = E.clamp(v / PX, 0, 0.1); L.box.enabled = true; });

    $('selFont').addEventListener('change', (e) => {
      const name = e.target.value;
      applyFont(name);
      if (!E.isFontAvailable(name)) E.toast('이 기기에 "' + name + '" 글꼴이 없어 대체 글꼴로 보여요.', 'warn');
    });

    // 공통: 회전·불투명도·숨기기
    bindRange('rngRot', (L, v) => { L.rotation = E.clamp(Math.round(v), -180, 180); }, null);
    bindRange('rngOpacity', (L, v) => { L.opacity = E.clamp(v / 100, 0, 1); }, null);
    $('btnRot0').addEventListener('click', () => edit((L) => { L.rotation = 0; }));
    $('btnHide').addEventListener('click', () => toggleHidden());

    // 이미지 보정·오버레이 (디자인 전체에 적용, 템플릿에 저장됨)
    const adj = (id, key) => $(id).addEventListener('input', (e) => editDesign((d) => { d.adjust[key] = E.clamp(+e.target.value / 100, -1, 1); }));
    adj('rngBright', 'brightness');
    adj('rngContrast', 'contrast');
    adj('rngSat', 'saturation');
    $('chkGray').addEventListener('change', (e) => editDesign((d) => { d.adjust.grayscale = e.target.checked; }));
    $('btnAdjReset').addEventListener('click', () => editDesign((d) => { d.adjust = E.defaultAdjust(); }));
    $('ovType').addEventListener('change', (e) => editDesign((d) => { d.overlay.type = e.target.value; }));
    $('ovColor').addEventListener('input', (e) => editDesign((d) => { d.overlay.color = e.target.value; if (d.overlay.type === 'none') d.overlay.type = 'bottom'; }));
    $('rngOv').addEventListener('input', (e) => editDesign((d) => { d.overlay.opacity = E.clamp(+e.target.value / 100, 0, 1); if (d.overlay.type === 'none') d.overlay.type = 'bottom'; }));

    // 스티커
    const grid = $('emojiGrid');
    for (const ch of E.STICKERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = ch;
      b.dataset.ch = ch;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', '스티커 ' + ch);
      b.addEventListener('click', () => { edit((L) => { L.char = ch; }, 'sticker'); renderLayerList(); });
      grid.appendChild(b);
    }
    $('stkCustom').addEventListener('input', (e) => {
      const v = e.target.value.trim();
      if (!v) return E.setStatus('stkWarn', '');
      const n = E.graphemes(v).length;
      if (n > 3) return E.setStatus('stkWarn', '스티커는 1~3자까지만 넣을 수 있어요.', 'warn');
      E.setStatus('stkWarn', '');
      edit((L) => { L.char = v; }, 'sticker');
      renderLayerList();
    });
    bindRange('rngStk', (L, v) => { L.size = E.clamp(v / 100, 0.02, 0.6); }, 'sticker');
    bindRange('rngStkX', (L, v) => { L.x = E.clamp(v / 100, 0, 1); }, 'sticker');
    bindRange('rngStkY', (L, v) => { L.y = E.clamp(v / 100, 0, 1); }, 'sticker');

    // 이미지 레이어
    bindRange('rngImgW', (L, v) => { L.width = E.clamp(v / 100, 0.05, 2); }, 'image');
    bindRange('rngImgX', (L, v) => { L.x = E.clamp(v / 100, 0, 1); }, 'image');
    bindRange('rngImgY', (L, v) => { L.y = E.clamp(v / 100, 0, 1); }, 'image');

    // 펜
    $('btnPen').addEventListener('click', () => setPen(!S.pen));
    $('btnPenToggle').addEventListener('click', () => setPen(!S.pen));
    $('penColor').addEventListener('input', (e) => { S.penColor = e.target.value; });
    $('rngPen').addEventListener('input', (e) => { S.penWidth = +e.target.value; $('outPen').textContent = S.penWidth + 'px'; });
    $('btnUndoStroke').addEventListener('click', () => edit((L) => { L.strokes.pop(); }, 'drawing'));

    // 레이어 추가·순서
    $('btnAddText').addEventListener('click', addText);
    $('btnAddSticker').addEventListener('click', () => addSticker());
    $('btnAddImage').addEventListener('click', () => $('fileLayerImage').click());
    $('btnDupLayer').addEventListener('click', duplicateLayer);
    $('btnDelLayer').addEventListener('click', deleteLayer);
    document.querySelectorAll('[data-order]').forEach((b) => b.addEventListener('click', () => moveLayer(b.dataset.order)));

    $('btnCrop').addEventListener('click', () => { setPen(false); E.Crop.enter(); });
    $('btnUndo').addEventListener('click', doUndo);
    $('btnRedo').addEventListener('click', doRedo);
  }

  /* ---------- 내 컴퓨터 글꼴 ---------- */
  let localFontNames = [];
  function bindLocalFonts() {
    const panel = $('localFontPanel');
    $('btnLocalFonts').addEventListener('click', async () => {
      panel.hidden = !panel.hidden;
      if (panel.hidden) return;
      $('fontName').focus();
      if (!E.canListLocalFonts()) {
        E.setStatus('fontStatus', '이 브라우저는 설치된 글꼴 목록을 가져올 수 없어요(크롬·엣지에서 가능). 글꼴 이름을 직접 입력하거나 "글꼴 파일 열기"를 쓰세요.', 'warn');
        return;
      }
      if (localFontNames.length) return;
      E.setStatus('fontStatus', '설치된 글꼴을 읽는 중… (브라우저가 허락을 물으면 "허용"을 눌러 주세요)');
      try {
        localFontNames = await E.listLocalFonts();
        const dl = $('localFontList');
        dl.textContent = '';
        for (const n of localFontNames) dl.appendChild(new Option(n));
        E.setStatus('fontStatus', '내 컴퓨터 글꼴 ' + localFontNames.length + '개를 찾았어요. 이름을 입력하면 목록에서 고를 수 있어요.', 'ok');
      } catch (e) {
        E.setStatus('fontStatus', '글꼴 목록을 가져오지 못했어요(' + (e.name === 'NotAllowedError' || e.name === 'SecurityError' ? '권한 거부' : e.message) + '). 글꼴 이름을 직접 입력해도 돼요.', 'warn');
      }
    });
    const use = () => {
      const name = $('fontName').value.trim();
      if (!name) return;
      if (!E.isValidFontName(name)) return E.setStatus('fontStatus', '글꼴 이름에 쓸 수 없는 글자가 있어요 (따옴표·세미콜론 등).', 'err');
      const known = localFontNames.includes(name) || E.isFontAvailable(name);
      if (!known) return E.setStatus('fontStatus', '이 기기에서 "' + name + '" 글꼴을 찾지 못했어요. 이름을 확인하거나 글꼴 파일을 열어 주세요.', 'err');
      E.addCustomFont(name, 'local');
      applyFont(name);
      E.setStatus('fontStatus', '"' + name + '" 글꼴을 적용했어요.', 'ok');
    };
    $('btnUseFont').addEventListener('click', use);
    $('fontName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); use(); } });

    const ff = $('fileFont');
    $('btnFontFile').addEventListener('click', () => ff.click());
    ff.addEventListener('change', async () => {
      const f = ff.files && ff.files[0];
      ff.value = '';
      if (!f) return;
      try {
        const name = await E.loadFontFile(f);
        applyFont(name);
        E.toast('글꼴 파일을 적용했어요: ' + name + ' (이 브라우저 창에서만 쓸 수 있어요)', 'ok');
      } catch (e) {
        E.toast('글꼴 파일을 열지 못했어요: ' + e.message, 'err');
      }
    });
  }

  /* ---------- 펜 ---------- */
  function setPen(on) {
    if (on && E.Crop.active) return;
    S.pen = !!on;
    syncControls();
    renderNow();
    if (S.pen) E.toast('펜 켜짐: 캔버스에 그리세요. Esc로 끄기', 'ok');
  }

  /* 캔버스 좌표 → 레이어 안쪽 좌표 (중심 기준, 회전 되돌림) */
  function toLocal(L, info, p) {
    const t = -(L.rotation || 0) * Math.PI / 180;
    const dx = p.x - info.cx, dy = p.y - info.cy;
    return { x: dx * Math.cos(t) - dy * Math.sin(t), y: dx * Math.sin(t) + dy * Math.cos(t) };
  }

  /* ---------- 캔버스에서 끌기·회전·그리기 ---------- */
  const SNAP = 0.012;
  let drag = null;

  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * canvas.width, y: (e.clientY - r.top) / r.height * canvas.height };
  }

  function hitTest(p) {
    const tol = 10;
    const layers = S.design.layers;
    for (let i = layers.length - 1; i >= 0; i--) {
      const L = layers[i];
      if (L.hidden) continue;
      const info = infoOf(L.id);
      if (!info) continue;
      const q = toLocal(L, info, p);
      const lo = info.local;
      if (q.x >= lo.l - tol && q.x <= lo.r + tol && q.y >= lo.t - tol && q.y <= lo.b + tol) return L;
    }
    return null;
  }

  function showGuides(v, h) {
    $('guideV').hidden = !v;
    $('guideH').hidden = !h;
    if (v || h) {
      const k = canvas.clientWidth / canvas.width;
      $('guideV').style.left = (canvas.width / 2 * k) + 'px';
      $('guideH').style.top = (canvas.height / 2 * k) + 'px';
      $('guideV').style.height = canvas.clientHeight + 'px';
      $('guideH').style.width = canvas.clientWidth + 'px';
    }
  }

  let pointLimitWarned = false;
  function startStroke(p) {
    let L = selected();
    if (!L || L.type !== 'drawing') {
      if (!canAdd()) return null;
      L = E.createDrawingLayer({ x: E.clamp(p.x / canvas.width, 0, 1), y: E.clamp(p.y / canvas.height, 0, 1) });
      S.design.layers.push(L);
      S.selectedId = L.id;
      renderLayerList();
      renderNow();
    }
    if (L.strokes.length >= E.SCHEMA_LIMITS.strokes) { E.toast('한 그리기 레이어에는 획을 ' + E.SCHEMA_LIMITS.strokes + '개까지 그릴 수 있어요. "펜"을 다시 눌러 새 레이어에 그리세요.', 'warn'); return null; }
    const info = infoOf(L.id);
    const q = toLocal(L, info, p);
    const stroke = { color: S.penColor, width: S.penWidth / PX, points: [[q.x / canvas.width, q.y / canvas.width]] };
    L.strokes.push(stroke);
    pointLimitWarned = false;
    return { mode: 'pen', id: L.id, stroke: stroke, last: p };
  }

  function bindDrag() {
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || E.Crop.active) return;
      if (e.target.closest('button') && e.target.id !== 'rotHandle') return;
      const p = canvasPoint(e);
      wrap.focus({ preventScroll: true });

      if (e.target.id === 'rotHandle') {
        const L = selected();
        const info = L && infoOf(L.id);
        if (!info) return;
        drag = { mode: 'rotate', id: L.id, cx: info.cx, cy: info.cy };
      } else if (S.pen) {
        drag = startStroke(p);
        if (!drag) return;
        scheduleRender();
      } else {
        const L = hitTest(p);
        if (!L) return;
        if (L.id !== S.selectedId) select(L.id);
        drag = { mode: 'move', id: L.id, p0: p, x0: L.x, y0: L.y };
        wrap.classList.add('dragging-layer');
      }
      wrap.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    wrap.addEventListener('pointermove', (e) => {
      if (E.Crop.active) return;
      const p = canvasPoint(e);
      if (!drag) {
        if (!S.pen) wrap.classList.toggle('can-drag', !!hitTest(p));
        return;
      }
      const L = S.design.layers.find((l) => l.id === drag.id);
      if (!L) return;

      if (drag.mode === 'rotate') {
        let a = Math.atan2(p.y - drag.cy, p.x - drag.cx) * 180 / Math.PI + 90;
        if (a > 180) a -= 360;
        if (e.shiftKey) a = Math.round(a / 15) * 15;
        else for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(a - s) < 3) a = s;
        L.rotation = E.clamp(Math.round(a), -180, 180);
        syncControls();
        scheduleRender();
        return;
      }

      if (drag.mode === 'pen') {
        if (Math.hypot(p.x - drag.last.x, p.y - drag.last.y) < 2) return;
        const total = L.strokes.reduce((n, s) => n + s.points.length, 0);
        if (total >= E.SCHEMA_LIMITS.points) {
          if (!pointLimitWarned) { E.toast('그리기 레이어 하나에 그릴 수 있는 양을 넘었어요. 새 레이어에 그려 주세요.', 'warn'); pointLimitWarned = true; }
          return;
        }
        const info = infoOf(L.id);
        const q = toLocal(L, info, p);
        drag.stroke.points.push([q.x / canvas.width, q.y / canvas.width]);
        drag.last = p;
        scheduleRender();
        return;
      }

      let nx = drag.x0 + (p.x - drag.p0.x) / canvas.width;
      let ny = drag.y0 + (p.y - drag.p0.y) / canvas.height;
      const sv = Math.abs(nx - 0.5) < SNAP && !e.altKey;
      const sh = Math.abs(ny - 0.5) < SNAP && !e.altKey;
      if (sv) nx = 0.5;
      if (sh) ny = 0.5;
      L.x = E.clamp(nx, 0, 1);
      L.y = E.clamp(ny, 0, 1);
      showGuides(sv, sh);
      syncControls();
      scheduleRender();
    });

    const end = () => {
      if (!drag) return;
      const wasPen = drag.mode === 'pen';
      drag = null;
      wrap.classList.remove('dragging-layer');
      showGuides(false, false);
      if (wasPen) { renderLayerList(); syncPen(); }
      renderNow();
      E.History.commit(); // 끌기·그리기·회전 한 번 = 되돌리기 한 단계
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    window.addEventListener('resize', updateSelectionBox);
  }

  /* ---------- 키보드 ---------- */
  function isTyping(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable ||
      (tag === 'INPUT' && !['button', 'checkbox', 'radio', 'color', 'file', 'range'].includes(el.type));
  }

  function bindKeys() {
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    document.addEventListener('keydown', (e) => {
      if (E.Crop.active || $('aiDialog').open) return;
      const mod = e.ctrlKey || e.metaKey;
      const typing = isTyping(e.target);

      if (mod && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
        if (typing) return; // 입력칸에서는 브라우저 기본 되돌리기
        e.preventDefault();
        if (e.code === 'KeyY' || e.shiftKey) doRedo(); else doUndo();
        return;
      }
      if (typing) return;

      if (mod && e.code === 'KeyD') { e.preventDefault(); duplicateLayer(); return; }
      if (mod && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        e.preventDefault();
        const up = e.code === 'BracketRight';
        moveLayer(e.shiftKey ? (up ? 'top' : 'bottom') : (up ? 'up' : 'down'));
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === 'Escape' && S.pen) { e.preventDefault(); setPen(false); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (selected()) { e.preventDefault(); deleteLayer(); } return; }
      if (e.code === 'KeyH') { e.preventDefault(); toggleHidden(); return; }
      if (e.code === 'KeyP') { e.preventDefault(); setPen(!S.pen); return; }

      const d = dirs[e.key];
      if (!d || e.target.type === 'range') return;
      const L = selected();
      if (!L) return;
      e.preventDefault();
      const step = e.shiftKey ? 0.05 : 0.005;
      edit((l) => {
        l.x = E.clamp(+(l.x + d[0] * step).toFixed(4), 0, 1);
        l.y = E.clamp(+(l.y + d[1] * step).toFixed(4), 0, 1);
      }, null);
    });
  }

  /* ---------- 이미지 ---------- */
  async function readImage(file, statusId) {
    if (statusId) E.setStatus(statusId, '"' + file.name + '" 확인 중…');
    try {
      return E.addAsset(await E.loadImageFile(file));
    } catch (err) {
      const msg = err && err.userFacing ? err.message : '파일을 불러오지 못했어요. PNG 또는 JPEG 이미지를 골라주세요.';
      E.setStatus('imageStatus', '거부됨: ' + msg + ' 지금 작업은 그대로예요.', 'err');
      E.toast(msg, 'err');
      return null;
    }
  }

  async function openImageFile(file) {
    const img = await readImage(file, 'imageStatus');
    if (!img) return;
    S.image = img;
    S.crop = null;
    E.setStatus('imageStatus', '불러옴: ' + img.name + ' · ' + img.kind.toUpperCase() + ' ' + img.width + '×' + img.height, 'ok');
    syncControls();
    renderNow();
  }

  async function openLayerImageFile(file) {
    const img = await readImage(file);
    if (!img) return;
    addImageLayer(img);
    E.setStatus('imageStatus', '이미지 레이어 추가: ' + img.name + ' ' + img.width + '×' + img.height, 'ok');
  }

  function bindImage() {
    const input = $('fileImage');
    document.querySelectorAll('[data-action="open-image"]').forEach((b) => b.addEventListener('click', () => input.click()));
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      input.value = '';
      if (f) openImageFile(f);
    });
    const li = $('fileLayerImage');
    li.addEventListener('change', () => {
      const f = li.files && li.files[0];
      li.value = '';
      if (f) openLayerImageFile(f);
    });
    $('btnClearImage').addEventListener('click', () => {
      if (!S.image) return;
      S.image = null; // 보관소에는 남겨 두어 되돌리기로 복구할 수 있다
      S.crop = null;
      E.setStatus('imageStatus', '이미지를 뺐어요. (Ctrl+Z로 되돌리기)');
      syncControls();
      renderNow();
    });

    // 창 전체에서 끌어다 놓기를 받아, 브라우저가 파일을 열어 작업이 날아가는 일을 막는다
    // 배경 이미지가 이미 있으면 이미지 레이어로 추가한다
    const stage = $('stage');
    let depth = 0;
    window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { e.preventDefault(); depth++; stage.classList.add('dragging'); } });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) stage.classList.remove('dragging'); });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0; stage.classList.remove('dragging');
      const files = e.dataTransfer.files;
      if (!files.length) return;
      if (files.length > 1) E.toast('여러 파일 중 첫 번째 파일만 불러와요.', 'warn');
      const f = files[0];
      if (/\.json$/i.test(f.name) || f.type === 'application/json') importJsonFile(f);
      else if (S.image) openLayerImageFile(f);
      else openImageFile(f);
    });
  }
  function hasFiles(e) {
    return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  }

  /* ---------- AI ---------- */
  function aiTarget(kind) {
    if (kind === 'background') return S.image ? { asset: S.image, apply: (a) => { S.image = a; } } : null;
    const L = selected();
    if (!L || L.type !== 'image') return null;
    const a = E.assets.get(L.assetId);
    return a ? { asset: a, apply: (na) => { L.assetId = na.id; } } : null;
  }

  function bindAI() {
    const G = E.AI.gemini;
    document.querySelectorAll('.ai-btn').forEach((b) => b.addEventListener('click', () => {
      const t = aiTarget(b.dataset.target);
      if (!t) return E.toast(b.dataset.target === 'background' ? '먼저 배경 이미지를 불러와 주세요.' : '이미지 레이어를 선택해 주세요.', 'warn');
      setPen(false);
      const done = (na) => {
        t.apply(na);
        syncControls();
        renderLayerList();
        renderNow();
        E.History.commit();
        E.toast('배경을 지웠어요. 마음에 들지 않으면 Ctrl+Z로 되돌리세요.', 'ok');
      };
      if (b.dataset.ai === 'gemini') {
        if (!G.signedIn()) return E.toast('먼저 AI 카드에서 Google로 로그인해 주세요.', 'warn');
        G.removeBackground(t.asset, done);
      } else {
        E.AI.removeBackgroundLocal(t.asset, done);
      }
    }));

    if (!G.configured()) return;
    $('geminiOff').hidden = true;
    $('geminiOn').hidden = false;
    document.querySelectorAll('.gemini-only').forEach((b) => { b.hidden = false; });
    $('gcpProject').value = G.project();
    $('gcpProject').addEventListener('change', (e) => G.setProject(e.target.value.trim()));

    const sync = () => {
      const on = G.signedIn();
      $('btnGLogin').hidden = on;
      $('btnGLogout').hidden = !on;
      $('btnSuggest').disabled = !on;
      $('gState').textContent = on ? '로그인됨' : '';
    };
    $('btnGLogin').addEventListener('click', async () => {
      E.setStatus('geminiStatus', 'Google 로그인 창을 여는 중…');
      try { await G.signIn(); E.setStatus('geminiStatus', '로그인했어요. 이제 Gemini 기능을 쓸 수 있어요.', 'ok'); }
      catch (e) { E.setStatus('geminiStatus', '로그인하지 못했어요: ' + e.message, 'err'); }
      sync();
    });
    $('btnGLogout').addEventListener('click', () => { G.signOut(); sync(); E.setStatus('geminiStatus', '로그아웃했어요.'); });
    $('btnSuggest').addEventListener('click', async () => {
      const ul = $('suggestList');
      ul.textContent = '';
      E.setStatus('geminiStatus', '지금 화면을 보고 문구를 고르는 중… (화면이 Google로 전송돼요)');
      $('btnSuggest').disabled = true;
      try {
        const list = await G.suggestCaptions(canvas);
        if (!list.length) throw new Error('추천 문구를 받지 못했어요.');
        for (const text of list) {
          const li = document.createElement('li');
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = text;
          b.addEventListener('click', () => {
            const L = selected();
            if (L && L.type === 'text') { edit((l) => { l.content = text; }, 'text'); renderLayerList(); }
            else if (canAdd()) pushLayer(E.createTextLayer({ content: text }));
          });
          li.appendChild(b);
          ul.appendChild(li);
        }
        E.setStatus('geminiStatus', '문구를 누르면 선택한 문구 레이어에 들어가요.', 'ok');
      } catch (e) {
        E.setStatus('geminiStatus', '실패했어요: ' + e.message, 'err');
      }
      sync();
    });
    sync();
  }

  /* ---------- 다운로드 ---------- */
  async function download() {
    if (E.Crop.active) return E.toast('자르기를 적용하거나 취소한 뒤 저장해 주세요.', 'warn');
    const btn = $('btnDownload');
    btn.disabled = true;
    try {
      await E.ensureFonts(S.design);
      renderNow();
      const fmt = $('fmt').value === 'jpeg' ? 'jpeg' : 'png';
      const type = fmt === 'jpeg' ? 'image/jpeg' : 'image/png';
      const blob = await new Promise((res) => canvas.toBlob(res, type, 0.92));
      if (!blob) throw new Error('이미지를 만들지 못했어요.');
      const name = 'eonda-' + S.design.ratio.replace(':', 'x') + '-' + E.stamp() + '.' + (fmt === 'jpeg' ? 'jpg' : 'png');
      E.downloadBlob(blob, name);
      E.toast('저장했어요: ' + name + ' (' + canvas.width + '×' + canvas.height + ')', 'ok');
    } catch (e) {
      E.toast('저장에 실패했어요: ' + e.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------- 템플릿 ---------- */
  function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function renderTplList() {
    const ul = $('tplList');
    ul.textContent = '';
    const all = E.Templates.all();
    if (!all.length) {
      const li = document.createElement('li');
      li.className = 'tpl-empty';
      li.textContent = '저장된 템플릿이 없어요.';
      ul.appendChild(li);
    }
    for (const t of all) {
      const li = document.createElement('li');
      li.className = 'tpl-item' + (t.id === S.activeTplId ? ' active' : '');
      li.dataset.id = t.id;

      const name = document.createElement('input');
      name.type = 'text';
      name.value = t.name;
      name.maxLength = E.SCHEMA_LIMITS.name;
      name.setAttribute('aria-label', '템플릿 이름');
      name.addEventListener('change', () => {
        const v = name.value.trim();
        if (!v) { name.value = t.name; return E.toast('이름은 비울 수 없어요.', 'warn'); }
        try { E.Templates.update(t.id, { name: v }); E.toast('이름을 바꿨어요: ' + v, 'ok'); renderTplList(); }
        catch (e) { name.value = t.name; E.toast(e.message, 'err'); }
      });
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });

      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.append(
        mkBtn('불러오기', 'load', () => loadTemplate(t.id)),
        mkBtn('덮어쓰기', 'save', () => overwriteTemplate(t.id)),
        mkBtn('삭제', 'delete', () => deleteTemplate(t.id), 'danger')
      );

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = t.ratio + ' · 레이어 ' + t.layers.length + '개 · 수정 ' + fmtDate(t.updatedAt);

      li.append(name, actions, meta);
      ul.appendChild(li);
    }
    $('tplCount').textContent = '저장된 템플릿 ' + all.length + '개';
  }

  function mkBtn(label, act, fn, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.act = act;
    if (cls) b.className = cls;
    b.addEventListener('click', fn);
    return b;
  }

  function noteImageLayersSkipped() {
    const n = S.design.layers.filter((l) => l.type === 'image').length;
    if (n) E.toast('이미지 레이어 ' + n + '개는 템플릿에 저장되지 않아요 (이미지는 저장하지 않는 원칙).', 'warn');
  }

  function createTemplate() {
    const input = $('tplName');
    const name = input.value.trim() || ('템플릿 ' + (E.Templates.count() + 1));
    try {
      const t = E.Templates.create(name, S.design);
      S.activeTplId = t.id;
      input.value = '';
      renderTplList();
      E.toast('템플릿을 저장했어요: ' + t.name, 'ok');
      noteImageLayersSkipped();
    } catch (e) {
      E.toast('저장하지 못했어요: ' + e.message, 'err');
    }
  }

  function loadTemplate(id) {
    const t = E.Templates.get(id);
    if (!t) return E.toast('템플릿을 찾을 수 없어요.', 'err');
    // 지금 올려 둔 이미지 레이어는 템플릿 아래쪽에 그대로 남긴다
    const keep = S.design.layers.filter((l) => l.type === 'image');
    S.design = E.designOf(t);
    S.design.layers = keep.concat(S.design.layers);
    E.loadDesignFonts(S.design);
    S.selectedId = null;
    S.activeTplId = id;
    syncControls();
    renderLayerList();
    renderNow();
    renderTplList();
    E.toast('불러왔어요: ' + t.name, 'ok');
    const missing = new Set(S.design.layers.filter((l) => l.type === 'text' && !E.isFontAvailable(l.fontFamily)).map((l) => l.fontFamily));
    if (missing.size) E.toast('이 기기에 없는 글꼴(' + Array.from(missing).join(', ') + ')은 대체 글꼴로 보여요.', 'warn');
  }

  function overwriteTemplate(id) {
    const t = E.Templates.get(id);
    if (!t) return;
    try {
      E.Templates.update(id, E.templateDesignOf(S.design));
      S.activeTplId = id;
      renderTplList();
      E.toast('현재 편집 내용으로 덮어썼어요: ' + t.name, 'ok');
      noteImageLayersSkipped();
    } catch (e) { E.toast('수정하지 못했어요: ' + e.message, 'err'); }
  }

  function deleteTemplate(id) {
    const t = E.Templates.get(id);
    if (!t) return;
    if (!window.confirm('"' + t.name + '" 템플릿을 삭제할까요?')) return;
    try {
      E.Templates.remove(id);
      if (S.activeTplId === id) S.activeTplId = null;
      renderTplList();
      E.toast('삭제했어요: ' + t.name, 'ok');
    } catch (e) { E.toast(e.message, 'err'); }
  }

  /* ---------- JSON ---------- */
  function exportJson() {
    const data = E.Templates.exportData();
    if (!data.templates.length) return E.toast('내보낼 템플릿이 없어요.', 'warn');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const name = 'eonda-templates-' + E.stamp() + '.json';
    E.downloadBlob(blob, name);
    E.setStatus('ioStatus', '내보냄: ' + name + ' (템플릿 ' + data.templates.length + '개)', 'ok');
  }

  async function importJsonFile(file) {
    const before = E.Templates.count();
    const fail = (msg) => {
      E.setStatus('ioStatus', '가져오기 거부: ' + msg + ' 기존 템플릿 ' + before + '개는 그대로예요.', 'err');
      E.toast('가져오기 거부: ' + msg, 'err');
    };
    if (file.size > 2 * 1024 * 1024) return fail('2MB를 넘는 파일은 가져올 수 없어요.');
    let text;
    try { text = await file.text(); } catch (e) { return fail('파일을 읽을 수 없어요.'); }
    let data;
    try { data = JSON.parse(text); } catch (e) { return fail('JSON 구문 오류예요 (' + e.message + ').'); }
    const r = E.Templates.importData(data);
    if (!r.ok) {
      const more = r.errors.length > 1 ? ' 외 ' + (r.errors.length - 1) + '건' : '';
      return fail(r.errors[0] + more);
    }
    renderTplList();
    const msg = '가져오기 완료: ' + r.before + '개 → ' + r.after + '개 (추가 ' + r.added + ', 덮어쓰기 ' + r.replaced + ')';
    E.setStatus('ioStatus', msg, 'ok');
    E.toast(msg, 'ok');
  }

  function bindTemplates() {
    $('btnTplCreate').addEventListener('click', createTemplate);
    $('tplName').addEventListener('keydown', (e) => { if (e.key === 'Enter') createTemplate(); });
    $('btnExport').addEventListener('click', exportJson);
    const fj = $('fileJson');
    $('btnImport').addEventListener('click', () => fj.click());
    fj.addEventListener('change', () => {
      const f = fj.files && fj.files[0];
      fj.value = '';
      if (f) importJsonFile(f);
    });
  }

  /* ---------- 시작 ---------- */
  function init() {
    E.onFontLoaded = () => { $('selFont').dataset.sig = ''; scheduleRender(); };
    E.Crop.init({
      state: S, canvas: canvas, wrap: wrap,
      onEnter: () => { $('selBox').hidden = true; $('dropHint').hidden = true; },
      onExit: () => { syncControls(); renderNow(); }
    });
    const r = E.Templates.load();
    if (!r.ok) E.toast(r.message, 'warn');
    bindControls();
    bindLocalFonts();
    bindDrag();
    bindKeys();
    bindImage();
    bindAI();
    bindTemplates();
    $('btnDownload').addEventListener('click', download);
    syncControls();
    renderLayerList();
    renderTplList();
    renderNow();
    E.History.init({ get: snapshot, set: restore, changed: updateHistoryButtons });
    updateHistoryButtons();
    // 글꼴이 준비되면 다시 그려서 대체 글꼴로 그려진 첫 화면을 바로잡는다
    Promise.resolve(E.fontReady).then(renderNow, renderNow);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', scheduleRender);
  }

  init();
})(window.Eonda);
