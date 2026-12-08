/* 얹다 — AI 기능
 *
 * 1) 브라우저 안 AI 배경 제거 (로그인·키·비용 없음)
 *    Google MediaPipe 대화형 분할(Apache 2.0)을 이 브라우저에서 실행한다. 사진은 기기 밖으로 나가지 않는다.
 *    남길 대상을 클릭하면(지울 곳은 '지울 곳' 모드로 클릭) 그 대상만 남긴 투명 PNG를 새로 만든다.
 *    원본은 그대로 두므로 되돌리기로 언제든 돌아갈 수 있다.
 *    엔진(wasm)은 vendor/mediapipe에 포함, 모델 파일은 처음 쓸 때 Google 서버에서 받는다.
 *    파일로 열었을 때(file://)는 브라우저가 엔진 로딩을 막으므로 웹 주소에서만 동작한다.
 *
 * 2) Google 로그인 + Gemini (선택 기능)
 *    config.js에 OAuth 클라이언트 ID가 있을 때만 보인다. 로그인한 사용자의 접근 토큰과
 *    사용자가 입력한 본인 Google Cloud 프로젝트 ID로 Gemini API를 부른다 → 사용량·요금은 그 사용자 프로젝트에 잡힌다.
 *    토큰은 메모리에만 두고 저장하지 않는다. 우리 쪽 서버나 API 키는 없다.
 */
(function (E) {
  'use strict';

  const CFG = window.EONDA_CONFIG || {};
  const $ = (id) => document.getElementById(id);

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => reject(new Error(src + ' 로딩 실패'));
      document.head.appendChild(s);
    });
  }

  function canvasOf(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  /* 이미지를 긴 변 max px 이하로 줄인 캔버스 */
  function scaled(asset, max) {
    const k = Math.min(1, max / Math.max(asset.width, asset.height));
    const c = canvasOf(asset.width * k, asset.height * k);
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(asset.el, 0, 0, c.width, c.height);
    return c;
  }

  function checker(ctx, w, h) {
    const s = 16;
    ctx.fillStyle = '#d9d9de';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b9b9c1';
    for (let y = 0; y < h; y += s) for (let x = (y / s) % 2 ? s : 0; x < w; x += s * 2) ctx.fillRect(x, y, s, s);
  }

  function newAsset(src, canvas) {
    return E.addAsset({
      el: canvas, url: null, name: src.name.replace(/\.[^.]+$/, '') + ' (배경 제거).png',
      kind: 'png', width: canvas.width, height: canvas.height
    });
  }

  /* ================= 브라우저 안 AI ================= */
  let segmenter = null;
  let segLoading = null;

  async function ensureSegmenter(onStatus) {
    if (segmenter) return segmenter;
    if (location.protocol === 'file:') {
      throw new Error('파일로 열었을 때는 브라우저 AI를 쓸 수 없어요. 웹 주소(https://…github.io/eoda/)에서 열어 주세요.');
    }
    if (!segLoading) {
      segLoading = (async () => {
        onStatus('AI 엔진 불러오는 중… (처음 한 번, 약 15MB)');
        if (!window.Vision) await loadScript('vendor/mediapipe/vision_bundle.js');
        const V = window.Vision;
        const fileset = await V.FilesetResolver.forVisionTasks(new URL('vendor/mediapipe/wasm', location.href).href);
        onStatus('AI 모델 불러오는 중…');
        segmenter = await V.InteractiveSegmenter.createFromModelPath(fileset, CFG.segmenterModelUrl);
        return segmenter;
      })().catch((e) => { segLoading = null; throw e; });
    }
    return segLoading;
  }

  /* 대화 상자 상태 */
  const D = {
    mode: null,        // 'local' | 'gemini'
    src: null,         // 원본 asset
    work: null,        // 분할에 쓰는 축소본
    pos: [], neg: [],  // 클릭한 점 (0~1)
    brush: 'keep',
    invert: false,
    mask: null,        // { w, h, alpha: Uint8ClampedArray }
    result: null,      // gemini 결과 캔버스
    onApply: null,
    busy: false
  };

  function status(msg, kind) {
    const el = $('aiStatus');
    el.textContent = msg || '';
    el.className = 'status ' + (kind || '');
  }

  function drawPreview() {
    const cv = $('aiCanvas');
    const base = D.work || (D.src && scaled(D.src, 1024));
    if (!base) return;
    if (cv.width !== base.width || cv.height !== base.height) { cv.width = base.width; cv.height = base.height; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);

    if (D.mode === 'gemini' && D.result) {
      checker(ctx, cv.width, cv.height);
      ctx.drawImage(D.result, 0, 0, cv.width, cv.height);
      return;
    }
    if (D.mask) {
      checker(ctx, cv.width, cv.height);
      ctx.drawImage(cutout(base, D.mask), 0, 0);
    } else {
      ctx.drawImage(base, 0, 0);
    }
    if (D.mode === 'local') {
      const r = Math.max(5, cv.width / 90);
      for (const [list, color] of [[D.pos, '#3ccf8e'], [D.neg, '#ff5d6c']]) {
        for (const p of list) {
          ctx.beginPath();
          ctx.arc(p.x * cv.width, p.y * cv.height, r, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.lineWidth = r / 2.5;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }
    }
  }

  /* 마스크를 image 크기에 맞춰 적용한 캔버스 */
  function cutout(image, mask) {
    const out = canvasOf(image.width, image.height);
    const o = out.getContext('2d');
    o.drawImage(image, 0, 0, out.width, out.height);
    const mc = canvasOf(mask.w, mask.h);
    const id = mc.getContext('2d').createImageData(mask.w, mask.h);
    for (let i = 0; i < mask.alpha.length; i++) {
      const a = D.invert ? 255 - mask.alpha[i] : mask.alpha[i];
      id.data[i * 4 + 3] = a;
    }
    mc.getContext('2d').putImageData(id, 0, 0);
    o.globalCompositeOperation = 'destination-in';
    o.imageSmoothingEnabled = true;
    o.imageSmoothingQuality = 'high';
    o.drawImage(mc, 0, 0, out.width, out.height);
    return out;
  }

  /* BrushMode 열거형은 번들에서 내보내지 않아 값을 직접 쓴다 (vision.d.ts: POSITIVE = 1, NEGATIVE = 2) */
  const BRUSH = { POSITIVE: 1, NEGATIVE: 2 };

  function runSegment() {
    const strokes = [];
    if (D.pos.length) strokes.push({ brushMode: BRUSH.POSITIVE, point: D.pos.slice(), isCompleted: true });
    if (D.neg.length) strokes.push({ brushMode: BRUSH.NEGATIVE, point: D.neg.slice(), isCompleted: true });
    if (!D.pos.length) { D.mask = null; return; }
    const m = segmenter.segment(strokes);
    let alpha;
    if (m.hasFloat32Array && m.hasFloat32Array()) {
      const f = m.getAsFloat32Array();
      alpha = new Uint8ClampedArray(f.length);
      for (let i = 0; i < f.length; i++) alpha[i] = f[i] * 255;
    } else {
      const u = m.getAsUint8Array();
      let max = 0;
      for (let i = 0; i < u.length; i++) if (u[i] > max) max = u[i];
      const k = max <= 1 ? 255 : 1;
      alpha = new Uint8ClampedArray(u.length);
      for (let i = 0; i < u.length; i++) alpha[i] = u[i] * k;
    }
    D.mask = { w: m.width, h: m.height, alpha: alpha };
    if (m.close) m.close();
  }

  function syncDialog() {
    const local = D.mode === 'local';
    $('aiLocalTools').hidden = !local;
    $('aiTitle').textContent = local ? 'AI 배경 제거 (기기 안에서)' : 'Gemini로 배경 제거';
    document.querySelectorAll('[data-brush]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.brush === D.brush)));
    $('aiInvert').checked = D.invert;
    $('btnAiApply').disabled = D.busy || !(local ? D.mask : D.result);
    $('aiCanvas').classList.toggle('clickable', local && !!segmenter && !D.busy);
  }

  function openDialog(mode, asset, onApply) {
    Object.assign(D, { mode: mode, src: asset, work: scaled(asset, 1024), pos: [], neg: [], brush: 'keep', invert: false, mask: null, result: null, onApply: onApply, busy: false });
    status('');
    drawPreview();
    syncDialog();
    $('aiDialog').showModal();
  }

  function closeDialog() {
    $('aiDialog').close();
    D.src = D.work = D.mask = D.result = null;
  }

  async function applyResult() {
    if (!D.onApply) return;
    let canvas;
    if (D.mode === 'local') {
      if (!D.mask) return;
      // 원본 해상도(긴 변 최대 4096px)에서 마스크를 다시 적용해 화질을 지킨다
      const full = scaled(D.src, 4096);
      canvas = cutout(full, D.mask);
    } else {
      canvas = D.result;
    }
    const a = newAsset(D.src, canvas);
    const cb = D.onApply;
    closeDialog();
    cb(a);
  }

  E.AI = {
    /* asset: 처리할 이미지, onApply(newAsset): 적용했을 때 */
    removeBackgroundLocal: async function (asset, onApply) {
      openDialog('local', asset, onApply);
      try {
        D.busy = true; syncDialog();
        await ensureSegmenter((m) => status(m));
        status('AI가 사진을 살펴보는 중…');
        await new Promise((r) => setTimeout(r, 30));
        segmenter.setImage(D.work);
        D.busy = false;
        status('남길 대상을 클릭하세요. 잘못 잡힌 곳은 "지울 곳"으로 바꿔 클릭하세요.', 'ok');
      } catch (e) {
        D.busy = false;
        status('브라우저 AI를 시작하지 못했어요: ' + e.message, 'err');
      }
      syncDialog();
    },

    gemini: null // 아래에서 채움
  };

  function bindDialog() {
    const cv = $('aiCanvas');
    cv.addEventListener('pointerdown', (e) => {
      if (D.mode !== 'local' || !segmenter || D.busy) return;
      const r = cv.getBoundingClientRect();
      const p = { x: E.clamp((e.clientX - r.left) / r.width, 0, 1), y: E.clamp((e.clientY - r.top) / r.height, 0, 1) };
      const erase = D.brush === 'erase' || e.altKey || e.button === 2;
      (erase ? D.neg : D.pos).push(p);
      try { runSegment(); status(D.mask ? '좋아요. 더 다듬으려면 계속 클릭하세요.' : '남길 대상을 먼저 클릭하세요.', 'ok'); }
      catch (err) { status('분할에 실패했어요: ' + err.message, 'err'); }
      drawPreview(); syncDialog();
    });
    cv.addEventListener('contextmenu', (e) => { if (D.mode === 'local') e.preventDefault(); });
    document.querySelectorAll('[data-brush]').forEach((b) => b.addEventListener('click', () => { D.brush = b.dataset.brush; syncDialog(); }));
    $('aiInvert').addEventListener('change', (e) => { D.invert = e.target.checked; drawPreview(); });
    $('btnAiReset').addEventListener('click', () => { D.pos = []; D.neg = []; D.mask = null; drawPreview(); syncDialog(); });
    $('btnAiCancel').addEventListener('click', closeDialog);
    $('btnAiApply').addEventListener('click', applyResult);
    $('aiDialog').addEventListener('cancel', () => { D.src = D.work = D.mask = D.result = null; });
  }

  /* ================= Google 로그인 + Gemini ================= */
  const G = {
    token: null,
    expires: 0,
    email: '',
    tokenClient: null,

    configured: () => !!CFG.googleClientId,
    signedIn: () => !!G.token && Date.now() < G.expires - 30000,
    project: () => { try { return localStorage.getItem('eonda.gcpProject') || ''; } catch (e) { return ''; } },
    setProject: (v) => { try { localStorage.setItem('eonda.gcpProject', v); } catch (e) { /* 무시 */ } },

    signIn: async function () {
      if (!G.configured()) throw new Error('이 사이트에는 Google 로그인이 설정되지 않았어요.');
      if (location.protocol === 'file:') throw new Error('Google 로그인은 웹 주소에서만 쓸 수 있어요.');
      if (!(window.google && google.accounts && google.accounts.oauth2)) await loadScript('https://accounts.google.com/gsi/client');
      return new Promise((resolve, reject) => {
        G.tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: CFG.googleClientId,
          scope: CFG.googleScopes.join(' '),
          callback: (resp) => {
            if (resp.error) return reject(new Error(resp.error_description || resp.error));
            G.token = resp.access_token;
            G.expires = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
            resolve(true);
          },
          error_callback: (err) => reject(new Error(err && err.message ? err.message : '로그인 창이 닫혔어요.'))
        });
        G.tokenClient.requestAccessToken({ prompt: '' });
      });
    },

    signOut: function () {
      if (G.token && window.google && google.accounts && google.accounts.oauth2) {
        try { google.accounts.oauth2.revoke(G.token, () => {}); } catch (e) { /* 무시 */ }
      }
      G.token = null;
      G.expires = 0;
    },

    call: async function (model, body) {
      if (!G.signedIn()) throw new Error('로그인이 만료됐어요. 다시 로그인해 주세요.');
      const project = G.project();
      if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(project)) throw new Error('Google Cloud 프로젝트 ID를 먼저 입력해 주세요.');
      const res = await fetch(CFG.geminiEndpoint + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + G.token,
          'Content-Type': 'application/json',
          'x-goog-user-project': project
        },
        body: JSON.stringify(body)
      });
      let data = null;
      try { data = await res.json(); } catch (e) { /* 아래에서 처리 */ }
      if (!res.ok) {
        const msg = data && data.error && data.error.message ? data.error.message : ('HTTP ' + res.status);
        if (res.status === 401) { G.token = null; throw new Error('로그인이 만료됐어요. 다시 로그인해 주세요.'); }
        if (res.status === 403) throw new Error('권한이 없어요. 프로젝트에서 Generative Language API가 켜져 있는지, 이 계정이 프로젝트를 쓸 수 있는지 확인해 주세요. (' + msg + ')');
        if (res.status === 429) throw new Error('사용 한도를 넘었어요. 잠시 후 다시 시도해 주세요. (' + msg + ')');
        throw new Error(msg);
      }
      return data;
    },

    removeBackground: async function (asset, onApply) {
      openDialog('gemini', asset, onApply);
      D.busy = true; syncDialog();
      status('Gemini에 사진을 보내 배경을 지우는 중… (사진이 Google로 전송돼요)');
      try {
        const src = scaled(asset, 1536);
        const b64 = src.toDataURL('image/png').split(',')[1];
        const data = await G.call(CFG.geminiImageModel, {
          contents: [{
            role: 'user',
            parts: [
              { inlineData: { mimeType: 'image/png', data: b64 } },
              { text: 'Keep the main subject of this photo exactly as it is (same position, size, colors and details). Replace the entire background with one flat, pure green color (#00FF00). No shadows, no gradients, no text, no new objects. Return only the edited image.' }
            ]
          }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
        });
        const part = findImagePart(data);
        if (!part) throw new Error('Gemini가 이미지를 돌려주지 않았어요. 다른 사진으로 다시 시도해 주세요.');
        const img = await decode('data:' + (part.mimeType || part.mime_type || 'image/png') + ';base64,' + part.data);
        D.result = chromaKey(img);
        D.busy = false;
        status('완료! 결과를 확인하고 적용하세요. 가장자리가 어색하면 "기기 안에서" 방식도 써 보세요.', 'ok');
      } catch (e) {
        D.busy = false;
        status('실패했어요: ' + e.message, 'err');
      }
      drawPreview(); syncDialog();
    },

    suggestCaptions: async function (canvas) {
      const k = Math.min(1, 768 / Math.max(canvas.width, canvas.height));
      const c = canvasOf(canvas.width * k, canvas.height * k);
      c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
      const b64 = c.toDataURL('image/jpeg', 0.85).split(',')[1];
      const data = await G.call(CFG.geminiTextModel, {
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: b64 } },
            { text: '이 이미지에 어울리는 SNS 카드용 한국어 문구를 5개 제안해 줘. 각 문구는 25자 이내, 서로 다른 분위기로. JSON 문자열 배열로만 답해.' }
          ]
        }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.9 }
      });
      const text = ((((data.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || '').join('');
      let list = [];
      try { list = JSON.parse(text); } catch (e) { list = text.split('\n'); }
      return (Array.isArray(list) ? list : []).map((s) => String(s).replace(/^[\s\-*\d.)"]+|["\s]+$/g, '').trim()).filter((s) => s && s.length <= 60).slice(0, 5);
    }
  };
  E.AI.gemini = G;

  function findImagePart(data) {
    for (const cand of (data && data.candidates) || []) {
      for (const p of ((cand.content || {}).parts) || []) {
        const d = p.inlineData || p.inline_data;
        if (d && d.data) return d;
      }
    }
    return null;
  }

  function decode(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('결과 이미지를 읽지 못했어요.'));
      im.src = src;
    });
  }

  /* 초록 배경을 투명하게 (가장자리는 부드럽게, 초록 번짐은 줄임) */
  function chromaKey(img) {
    const c = canvasOf(img.naturalWidth, img.naturalHeight);
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height);
    const p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i], g = p[i + 1], b = p[i + 2];
      const greenness = g - Math.max(r, b);
      if (greenness > 90) p[i + 3] = 0;
      else if (greenness > 30) {
        p[i + 3] = Math.round(255 * (90 - greenness) / 60);
        p[i + 1] = Math.max(r, b);
      }
    }
    x.putImageData(d, 0, 0);
    return c;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindDialog);
  else bindDialog();
})(window.Eonda);
