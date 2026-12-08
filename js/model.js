/* 얹다 — 데이터 모델(기본값, 비율, 글꼴, 스티커) */
(function (E) {
  'use strict';

  E.RATIOS = {
    '1:1': { w: 1080, h: 1080, label: '1:1 정사각' },
    '4:5': { w: 1080, h: 1350, label: '4:5 피드' },
    '9:16': { w: 1080, h: 1920, label: '9:16 스토리' }
  };

  /* 글꼴: 모두 SIL OFL 1.1. 필요할 때만 불러온다(js/fonts.js).
   * variable: 굵기를 바꿀 수 있는지. 아닌 글꼴은 굵기 선택을 막아 가짜 굵게(합성)를 피한다.
   * 대체 글꼴로 Pretendard를 두어, 글꼴에 없는 글자도 비슷한 모양으로 나온다. */
  const FALLBACK = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  E.FONTS = {
    'Pretendard': { label: '프리텐다드 (본문)', key: 'pretendard', file: 'fonts/PretendardVariable.woff2', weight: '45 920', variable: true, css: FALLBACK },
    'Black Han Sans': { label: '검은고딕 (굵은 제목)', key: 'blackhansans', file: 'fonts/BlackHanSans-Regular.woff2', weight: '100 900', variable: false, css: '"Black Han Sans", ' + FALLBACK },
    'Nanum Pen Script': { label: '나눔손글씨 펜 (손글씨)', key: 'nanumpen', file: 'fonts/NanumPenScript-Regular.woff2', weight: '100 900', variable: false, css: '"Nanum Pen Script", ' + FALLBACK }
  };

  E.isBuiltinFont = (name) => typeof name === 'string' && Object.prototype.hasOwnProperty.call(E.FONTS, name);
  /* 내 컴퓨터 글꼴 이름: 글자·숫자·공백·일부 기호만 (따옴표·세미콜론 등은 막아 CSS 주입 방지) */
  E.SAFE_FONT_NAME = /^[\p{L}\p{N} _\-.()&+]{1,64}$/u;
  E.isValidFontName = (name) => E.isBuiltinFont(name) || (typeof name === 'string' && name.trim() === name && E.SAFE_FONT_NAME.test(name));
  E.fontCss = function (family) {
    if (E.isBuiltinFont(family)) return E.FONTS[family].css;
    if (E.isValidFontName(family)) return '"' + family + '", ' + FALLBACK;
    return FALLBACK;
  };

  E.EMOJI_CSS = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Segoe UI Symbol", sans-serif';
  E.STICKERS = ['🔥', '✨', '🎉', '❤️', '😂', '😎', '🥹', '👍', '👀', '💯', '⭐', '🌸',
    '☕', '🍀', '🎵', '📌', '💡', '🚀', '🌈', '😭', '🙏', '💥', '⚡', '🐶'];

  E.ALIGNS = ['left', 'center', 'right'];
  E.WEIGHTS = [400, 600, 800, 900];
  E.OVERLAYS = ['none', 'bottom', 'top', 'full'];
  E.MAX_LAYERS = 30;
  E.HISTORY_LIMIT = 25;

  /* 불러온 이미지 보관소 (배경 이미지 + 이미지 레이어). 템플릿·JSON에는 들어가지 않는다 */
  E.assets = new Map();
  E.addAsset = function (a) {
    a.id = a.id || E.uuid();
    E.assets.set(a.id, a);
    return a;
  };

  /* 레이어 목록에 보일 짧은 이름 */
  E.layerLabel = function (L) {
    if (L.type === 'sticker') return '스티커 ' + L.char;
    if (L.type === 'image') {
      const a = E.assets.get(L.assetId);
      return a ? a.name : '(없는 이미지)';
    }
    if (L.type === 'drawing') return '그림 ' + L.strokes.length + '획';
    const first = (L.content || '').split('\n').find((l) => l.trim() !== '');
    if (!first) return '(빈 문구)';
    const g = E.graphemes(first.trim());
    return g.length > 16 ? g.slice(0, 16).join('') + '…' : g.join('');
  };

  E.createTextLayer = function (over) {
    return Object.assign({
      id: E.uuid(),
      type: 'text',
      content: '사진 위에 글을 얹어보세요',
      x: 0.5,
      y: 0.82,
      width: 0.86,
      fontSize: 0.07,
      autoFit: { enabled: false, maxLines: 2, minSize: 0.03 },
      fontFamily: 'Pretendard',
      fontWeight: 800,
      color: '#ffffff',
      align: 'center',
      lineHeight: 1.3,
      rotation: 0,
      opacity: 1,
      stroke: { enabled: false, color: '#000000', width: 0.006 },
      shadow: { enabled: true, color: '#000000', blur: 0.012, x: 0, y: 0.003 },
      box: { enabled: false, color: '#000000', opacity: 0.55, padding: 0.022, radius: 0.012 },
      hidden: false
    }, over || {});
  };

  E.createStickerLayer = function (over) {
    return Object.assign({
      id: E.uuid(),
      type: 'sticker',
      char: '🔥',
      x: 0.82,
      y: 0.16,
      size: 0.14,
      rotation: 0,
      opacity: 1,
      hidden: false
    }, over || {});
  };

  E.createImageLayer = function (asset, over) {
    return Object.assign({
      id: E.uuid(),
      type: 'image',
      assetId: asset.id,
      x: 0.5,
      y: 0.5,
      width: 0.45,
      rotation: 0,
      opacity: 1,
      hidden: false
    }, over || {});
  };

  E.createDrawingLayer = function (over) {
    return Object.assign({
      id: E.uuid(),
      type: 'drawing',
      x: 0.5,
      y: 0.5,
      rotation: 0,
      opacity: 1,
      hidden: false,
      strokes: []
    }, over || {});
  };

  E.defaultAdjust = () => ({ brightness: 0, contrast: 0, saturation: 0, grayscale: false });
  E.defaultOverlay = () => ({ type: 'none', color: '#000000', opacity: 0.6 });

  E.createDesign = function () {
    return {
      ratio: '4:5',
      background: '#1c1c1f',
      adjust: E.defaultAdjust(),
      overlay: E.defaultOverlay(),
      layers: [E.createTextLayer()]
    };
  };

  /* 템플릿용: 이미지 레이어는 빼고 저장한다 (이미지는 저장하지 않는 원칙) */
  E.templateDesignOf = function (src) {
    const d = E.designOf(src);
    d.layers = d.layers.filter((l) => l.type !== 'image');
    return d;
  };

  /* 디자인 복사 (배경 이미지·자르기 영역은 디자인이 아니라 따로 관리) */
  E.designOf = function (src) {
    return {
      ratio: src.ratio,
      background: src.background,
      adjust: E.clone(src.adjust || E.defaultAdjust()),
      overlay: E.clone(src.overlay || E.defaultOverlay()),
      layers: E.clone(src.layers)
    };
  };
})(window.Eonda);
