/* 얹다 — 되돌리기 / 다시 실행 (최대 25단계)
 * 화면이 다시 그려질 때마다 touch()를 부르고, 조작이 0.35초 멈추면 그때 상태를 한 단계로 기록한다.
 * 그래서 슬라이더를 끌거나 문구를 이어서 칠 때 한 글자·한 픽셀마다 단계가 쌓이지 않는다.
 * 기록하는 것: 디자인(레이어·비율·보정 등) + 배경 이미지와 자르기 영역.
 * 이미지 픽셀은 보관소(E.assets)에 그대로 두고 ID만 기록하므로 메모리를 크게 쓰지 않는다.
 */
(function (E) {
  'use strict';

  const DELAY = 350;
  let undo = [], redo = [];
  let current = null;
  let timer = 0;
  let io = null; // { get(): snapshot 객체, set(snapshot), changed() }

  function snap() { return JSON.stringify(io.get()); }

  const H = {
    get limit() { return E.HISTORY_LIMIT; },

    init: function (handlers) {
      io = handlers;
      current = snap();
      undo = []; redo = [];
    },

    touch: function () {
      if (!io) return;
      clearTimeout(timer);
      timer = setTimeout(H.commit, DELAY);
    },

    /* 바뀐 것이 있으면 한 단계로 기록 */
    commit: function () {
      if (!io) return false;
      clearTimeout(timer);
      timer = 0;
      const now = snap();
      if (now === current) return false;
      undo.push(current);
      if (undo.length > E.HISTORY_LIMIT) undo.shift();
      redo = [];
      current = now;
      io.changed();
      return true;
    },

    undo: function () {
      H.commit();
      if (!undo.length) return false;
      redo.push(current);
      current = undo.pop();
      io.set(JSON.parse(current));
      io.changed();
      return true;
    },

    redo: function () {
      H.commit();
      if (!redo.length) return false;
      undo.push(current);
      current = redo.pop();
      io.set(JSON.parse(current));
      io.changed();
      return true;
    },

    counts: function () { return { undo: undo.length, redo: redo.length }; }
  };

  E.History = H;
})(window.Eonda);
