/* 얹다 — 공용 유틸리티 */
window.Eonda = window.Eonda || {};
(function (E) {
  'use strict';

  E.uuid = function () {
    if (window.crypto && typeof crypto.randomUUID === 'function') {
      try { return crypto.randomUUID(); } catch (e) { /* 아래 대체 방식 사용 */ }
    }
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };

  E.clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  E.clone = (o) => JSON.parse(JSON.stringify(o));
  E.isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  E.HEX = /^#[0-9a-fA-F]{6}$/;

  E.stamp = function () {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  };

  /* 알림: 잠깐 떴다 사라지는 토스트 */
  E.toast = function (msg, kind) {
    const box = document.getElementById('toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || 'info');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.classList.add('hide'), 3800);
    setTimeout(() => el.remove(), 4300);
  };

  /* 화면에 남는 상태 문구 */
  E.setStatus = function (id, msg, kind) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'status ' + (kind || '');
  };

  E.downloadBlob = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
})(window.Eonda);
