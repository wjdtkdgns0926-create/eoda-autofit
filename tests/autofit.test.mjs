// 얹다 — 문구 자동 맞춤 고정 검사 10개 (T01~T10)
// 실행: node --test tests/autofit.test.mjs   (Node 20 이상, 설치할 패키지 없음)
//
// ⚠ 이 파일은 작업 시작 전에 고정했습니다. 검사 삭제·조건 완화·기대값 변경 금지.
//
// 검사 대상: js/autofit.js 의 fitText(text, options, measure)
//   options = { width, maxLines, maxSize, minSize, step }   (step 생략 시 1)
//   measure(str, px) => 그 글자 크기로 그렸을 때의 폭
//   반환값  = { fontSize, lines, truncated }
//
// 결과가 기기·글꼴에 따라 달라지지 않도록, 실제 캔버스 대신 아래 고정 규칙의 측정기를 씁니다.
//   한글 음절 1.0em · 이모지 1.2em · 공백 0.3em · 그 밖의 글자(영문·숫자·기호·…) 0.55em

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { fitText } = require('../js/autofit.js');

const seg = new Intl.Segmenter('ko', { granularity: 'grapheme' });
function em(g) {
  if (/\p{Extended_Pictographic}/u.test(g)) return 1.2;
  if (/^[가-힣]$/.test(g)) return 1.0;
  if (/^\s+$/.test(g)) return 0.3;
  return 0.55;
}
function measure(str, px) {
  let w = 0;
  for (const { segment } of seg.segment(String(str))) w += em(segment) * px;
  return w;
}

// 기본 설정: 글상자 폭 100, 최대 2줄, 글자 크기 20 → 10 사이에서 1씩 줄임
const BASE = { width: 100, maxLines: 2, maxSize: 20, minSize: 10 };

// 모든 결과에 공통으로 보이는 조건: 줄 수가 최대 줄 수 이하, 어느 줄도 글상자 폭을 넘지 않음
function run(text, over) {
  const opts = Object.assign({}, BASE, over || {});
  const r = fitText(text, opts, measure);
  const maxLines = Math.max(1, opts.maxLines);
  assert.ok(r.lines.length <= maxLines, '줄 수 ' + r.lines.length + '가 최대 ' + maxLines + '줄을 넘음');
  for (const ln of r.lines) {
    assert.ok(measure(ln, r.fontSize) <= opts.width + 1e-9, '"' + ln + '" 줄이 글상자 폭을 넘음');
  }
  return r;
}

test('T01 짧은 문구는 최대 크기 그대로 한 줄', () => {
  const r = run('안녕');
  assert.deepEqual(r, { fontSize: 20, lines: ['안녕'], truncated: false });
});

test('T02 두 줄이면 들어가는 문구는 크기를 줄이지 않음', () => {
  const r = run('가나다 라마바');
  assert.deepEqual(r, { fontSize: 20, lines: ['가나다', '라마바'], truncated: false });
});

test('T03 넘치는 문구는 최대 줄 수에 들어가는 가장 큰 크기로 줄임', () => {
  const r = run('가나다라 마바사아 자차카타');
  assert.deepEqual(r, { fontSize: 12, lines: ['가나다라 마바사아', '자차카타'], truncated: false });
});

test('T04 최소 크기에서도 넘치면 최대 줄 수까지만 남기고 말줄임(…)', () => {
  const r = run('가나다라마바사아자차'.repeat(3));
  assert.deepEqual(r, { fontSize: 10, lines: ['가나다라마바사아자차', '가나다라마바사아자…'], truncated: true });
});

test('T05 빈 문구·공백만 있는 문구는 줄 없이 최대 크기', () => {
  assert.deepEqual(run(''), { fontSize: 20, lines: [], truncated: false });
  assert.deepEqual(run('   '), { fontSize: 20, lines: [], truncated: false });
});

test('T06 사용자가 엔터로 나눈 줄이 최대 줄 수보다 많으면 최소 크기 + 말줄임', () => {
  const r = run('하나\n둘\n셋');
  assert.deepEqual(r, { fontSize: 10, lines: ['하나', '둘…'], truncated: true });
});

test('T07 띄어쓰기 없는 긴 주소는 글자 단위로 나눠 맞춤', () => {
  const r = run('https://example.com/abcdefghij');
  assert.deepEqual(r, { fontSize: 12, lines: ['https://example', '.com/abcdefghij'], truncated: false });
});

test('T08 말줄임할 때 이모지(가족 이모지 ZWJ 조합)를 중간에서 자르지 않음', () => {
  const fam = '👨‍👩‍👧';
  const r = run(fam.repeat(10), { maxLines: 1 });
  assert.deepEqual(r, { fontSize: 10, lines: [fam.repeat(7) + '…'], truncated: true });
});

test('T09 붙여넣기 상한인 2,000자 문구도 최대 줄 수로 잘라 돌려줌', () => {
  const r = run('가'.repeat(2000), { maxLines: 3 });
  assert.deepEqual(r, { fontSize: 10, lines: ['가'.repeat(10), '가'.repeat(10), '가'.repeat(9) + '…'], truncated: true });
});

test('T10 최소 크기를 최대 크기보다 크게 넣으면 최대 크기 하나만 시도', () => {
  const r = run('가나다라 마바사아 자차카타', { minSize: 30, maxSize: 20 });
  assert.deepEqual(r, { fontSize: 20, lines: ['가나다라', '마바사아…'], truncated: true });
});
