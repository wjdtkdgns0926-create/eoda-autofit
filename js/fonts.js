/* 얹다 — 글꼴 불러오기
 * 웹(https)에서는 fonts/ 폴더의 woff2를 불러오고,
 * 파일을 더블클릭해서 연 경우(file://)에는 브라우저가 글꼴 파일 요청을 막으므로
 * 같은 글꼴을 담은 js/font-embed-*.js를 스크립트로 읽어 등록한다.
 * 기본 글꼴(Pretendard)만 처음에 불러오고, 나머지는 쓰일 때 불러온다.
 */
(function (E) {
  'use strict';

  const jobs = {};

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(src + ' 로딩 실패'));
      document.head.appendChild(s);
    });
  }

  function b64ToBuffer(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  /* 글꼴 하나를 불러온다. 같은 글꼴은 한 번만 불러오고, 끝나면 E.onFontLoaded를 부른다 */
  E.loadFont = function (family) {
    const f = E.FONTS[family];
    if (!f) return Promise.resolve(false);
    if (jobs[family]) return jobs[family];
    jobs[family] = (async function () {
      if (typeof FontFace === 'undefined' || !document.fonts) return false;
      const desc = { weight: f.weight, style: 'normal', display: 'swap' };
      try {
        let face;
        if (location.protocol === 'file:') {
          await loadScript('js/font-embed-' + f.key + '.js');
          const store = window.EONDA_FONTS_B64 || {};
          face = new FontFace(family, b64ToBuffer(store[f.key]), desc);
          delete store[f.key];
        } else {
          face = new FontFace(family, 'url("' + f.file + '") format("woff2")', desc);
        }
        await face.load();
        document.fonts.add(face);
        if (typeof E.onFontLoaded === 'function') E.onFontLoaded(family);
        return true;
      } catch (e) {
        console.warn('[얹다] "' + family + '" 글꼴을 불러오지 못해 대체 글꼴로 표시합니다:', e);
        return false;
      }
    })();
    return jobs[family];
  };

  E.isFontLoaded = function (family) {
    return !!jobs[family];
  };

  /* 디자인에서 쓰는 기본 글꼴을 모두 불러온다 (내 컴퓨터 글꼴은 이미 설치돼 있으므로 건너뜀) */
  E.loadDesignFonts = function (design) {
    const fams = new Set(['Pretendard']);
    for (const L of design.layers) if (L.type === 'text' && E.isBuiltinFont(L.fontFamily)) fams.add(L.fontFamily);
    return Promise.all(Array.from(fams, (f) => E.loadFont(f)));
  };

  /* ---------- 내 컴퓨터 글꼴 ----------
   * 1) 크롬·엣지: Local Font Access API(queryLocalFonts)로 설치된 글꼴 목록을 가져온다 (사용자 허락 필요)
   * 2) 모든 브라우저: 글꼴 이름을 직접 입력 → 실제로 설치돼 있는지 글자 폭을 비교해 확인
   * 3) 모든 브라우저: 글꼴 파일(.ttf .otf .woff .woff2)을 열어 이번 세션에서 사용
   * 글꼴 파일이나 목록은 어디에도 보내지 않고, 이 브라우저 안에서만 쓴다.
   */
  E.customFonts = new Map(); // 이름 → { source: 'local' | 'name' | 'file' }

  E.canListLocalFonts = () => typeof window.queryLocalFonts === 'function';

  E.listLocalFonts = async function () {
    const fonts = await window.queryLocalFonts();
    const fams = new Set();
    for (const f of fonts) if (E.isValidFontName(f.family)) fams.add(f.family);
    return Array.from(fams).sort((a, b) => a.localeCompare(b, 'ko'));
  };

  /* 설치 여부 확인: 서로 다른 두 대체 글꼴과 폭이 하나라도 다르면 그 글꼴이 실제로 쓰인 것 */
  const probe = document.createElement('canvas').getContext('2d');
  const SAMPLE = 'mmmmmmmmmmlli 가나다라마바 WwQq 1234';
  E.isFontAvailable = function (name) {
    if (E.isBuiltinFont(name)) return true;
    if (!E.isValidFontName(name)) return false;
    for (const base of ['monospace', 'serif']) {
      probe.font = '40px ' + base;
      const a = probe.measureText(SAMPLE).width;
      probe.font = '40px "' + name + '", ' + base;
      const b = probe.measureText(SAMPLE).width;
      if (Math.abs(a - b) > 0.5) return true;
    }
    return false;
  };

  E.addCustomFont = function (name, source) {
    if (!E.isValidFontName(name) || E.isBuiltinFont(name)) return false;
    E.customFonts.set(name, { source: source });
    return true;
  };

  /* 글꼴 파일 열기: 파일 이름을 글꼴 이름으로 쓴다 */
  E.loadFontFile = async function (file) {
    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('글꼴 파일(.ttf .otf .woff .woff2)만 열 수 있어요.');
    if (file.size > 30 * 1024 * 1024) throw new Error('30MB를 넘는 글꼴 파일은 열 수 없어요.');
    let name = file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _\-.()&+]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 64);
    if (!name) name = '내 글꼴';
    if (E.isBuiltinFont(name)) name += ' (파일)';
    const face = new FontFace(name, await file.arrayBuffer(), { weight: '100 900' });
    await face.load();
    document.fonts.add(face);
    E.addCustomFont(name, 'file');
    if (typeof E.onFontLoaded === 'function') E.onFontLoaded(name);
    return name;
  };

  E.fontReady = E.loadFont('Pretendard');
})(window.Eonda);
