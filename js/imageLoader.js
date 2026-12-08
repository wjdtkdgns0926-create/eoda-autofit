/* 얹다 — 이미지 불러오기
 * 확장자가 아니라 파일 앞부분(매직 바이트)으로 형식을 판별한다.
 * 디코딩까지 성공한 뒤에만 결과를 돌려주므로, 실패해도 기존 작업은 그대로다.
 */
(function (E) {
  'use strict';

  const MAX_BYTES = 40 * 1024 * 1024;   // 40MB
  const MAX_SIDE = 12000;               // 한 변 최대 픽셀
  const MAX_PIXELS = 80 * 1000 * 1000;  // 8천만 화소

  function sniff(b) {
    const s = (i, str) => str.split('').every((c, k) => b[i + k] === c.charCodeAt(0));
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 && b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A) return 'png';
    if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpeg';
    if (s(0, 'GIF8')) return 'gif';
    if (s(0, 'RIFF') && s(8, 'WEBP')) return 'webp';
    if (s(0, 'BM')) return 'bmp';
    if (s(4, 'ftyp')) return (s(8, 'heic') || s(8, 'heix') || s(8, 'mif1')) ? 'heic' : (s(8, 'avif') ? 'avif' : 'mp4');
    if (s(0, '%PDF')) return 'pdf';
    if (s(0, '<svg') || s(0, '<?xml')) return 'svg';
    if (s(0, 'II*') || (b[0] === 0x4D && b[1] === 0x4D && b[2] === 0 && b[3] === 0x2A)) return 'tiff';
    return 'unknown';
  }

  const NAMES = {
    gif: 'GIF', webp: 'WebP', bmp: 'BMP', heic: 'HEIC', avif: 'AVIF', mp4: '동영상',
    pdf: 'PDF', svg: 'SVG', tiff: 'TIFF'
  };

  function reject(reason) {
    const err = new Error(reason);
    err.userFacing = true;
    return err;
  }

  E.loadImageFile = async function (file) {
    if (!file) throw reject('선택된 파일이 없어요.');
    if (file.size === 0) throw reject('"' + file.name + '"은(는) 빈 파일이에요. PNG 또는 JPEG 이미지를 골라주세요.');
    if (file.size > MAX_BYTES) throw reject('"' + file.name + '"은(는) 40MB를 넘어서 불러올 수 없어요.');

    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const kind = sniff(head);
    if (kind !== 'png' && kind !== 'jpeg') {
      const what = NAMES[kind] ? NAMES[kind] + ' 형식' : '이미지가 아니거나 알 수 없는 형식';
      throw reject('"' + file.name + '"은(는) ' + what + '이라 불러올 수 없어요. PNG 또는 JPEG만 지원해요.');
    }

    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject2) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject2(reject('"' + file.name + '"은(는) ' + kind.toUpperCase() + ' 파일이지만 손상되어 열 수 없어요.'));
        im.src = url;
      });
      if (typeof img.decode === 'function') { try { await img.decode(); } catch (e) { /* onload로 충분 */ } }
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) throw reject('"' + file.name + '"의 크기를 읽을 수 없어요.');
      if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
        throw reject('"' + file.name + '"(' + w + '×' + h + ')은(는) 너무 커요. 한 변 ' + MAX_SIDE + 'px, 8천만 화소 이하만 불러올 수 있어요.');
      }
      return { el: img, url: url, name: file.name, kind: kind, width: w, height: h };
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
  };
})(window.Eonda);
