/* 얹다 — 템플릿 저장소 (localStorage)
 * 모든 조작은 배열 인덱스가 아닌 고유 ID로 한다.
 * 저장에 실패하면 메모리 목록도 바꾸지 않는다.
 */
(function (E) {
  'use strict';

  const KEY = 'eonda.templates.v1';
  let list = [];

  function persist(next) {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, templates: next }));
    list = next;
  }

  E.Templates = {
    KEY: KEY,

    load: function () {
      let raw = null;
      try { raw = localStorage.getItem(KEY); } catch (e) { list = []; return { ok: false, message: '브라우저 저장소를 쓸 수 없어 템플릿을 저장할 수 없어요.' }; }
      if (!raw) { list = []; return { ok: true }; }
      try {
        const data = JSON.parse(raw);
        const errs = E.validateImport(data);
        if (errs.length && !(E.isObj(data) && Array.isArray(data.templates) && data.templates.length === 0)) throw new Error(errs[0]);
        list = (data.templates || []).map(E.normalizeTemplate);
        return { ok: true };
      } catch (e) {
        try { localStorage.setItem(KEY + '.broken-' + Date.now(), raw); } catch (e2) { /* 무시 */ }
        list = [];
        return { ok: false, message: '저장된 템플릿 데이터가 손상되어 백업 후 비웠어요.' };
      }
    },

    all: function () { return list.slice(); },
    get: function (id) { return list.find((t) => t.id === id) || null; },
    count: function () { return list.length; },

    create: function (name, design) {
      const now = new Date().toISOString();
      const t = E.normalizeTemplate(Object.assign({ id: E.uuid(), name: name, createdAt: now, updatedAt: now }, E.templateDesignOf(design)));
      const errs = E.validateTemplate(t);
      if (errs.length) throw new Error(errs[0]);
      persist(list.concat([t]));
      return t;
    },

    update: function (id, patch) {
      const cur = this.get(id);
      if (!cur) throw new Error('템플릿을 찾을 수 없어요.');
      const next = E.normalizeTemplate(Object.assign({}, cur, E.clone(patch), { id: id, createdAt: cur.createdAt, updatedAt: new Date().toISOString() }));
      const errs = E.validateTemplate(next);
      if (errs.length) throw new Error(errs[0]);
      persist(list.map((t) => (t.id === id ? next : t)));
      return next;
    },

    remove: function (id) {
      if (!this.get(id)) throw new Error('템플릿을 찾을 수 없어요.');
      persist(list.filter((t) => t.id !== id));
    },

    /* 가져오기: 검증을 통과한 데이터만 합친다 (같은 ID는 덮어쓰기, 새 ID는 추가) */
    importData: function (data) {
      const errs = E.validateImport(data);
      if (errs.length) return { ok: false, errors: errs };
      const incoming = data.templates.map(E.normalizeTemplate);
      const before = list.length;
      const byId = new Map(list.map((t) => [t.id, t]));
      let added = 0, replaced = 0;
      for (const t of incoming) {
        if (byId.has(t.id)) replaced++; else added++;
        byId.set(t.id, t);
      }
      // 기존 순서를 지키면서 덮어쓴 항목은 제자리에 두고, 새 항목은 뒤에 붙인다
      const merged = list.map((t) => byId.get(t.id)).concat(incoming.filter((n) => !list.some((t) => t.id === n.id)));
      try { persist(merged); } catch (e) {
        return { ok: false, errors: ['브라우저 저장 공간이 부족해 가져오지 못했어요. 기존 템플릿은 그대로예요.'] };
      }
      return { ok: true, before: before, after: list.length, added: added, replaced: replaced };
    },

    exportData: function () {
      return { version: 1, templates: E.clone(list) };
    }
  };
})(window.Eonda);
