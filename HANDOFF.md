# HANDOFF — 얹다 문구 자동 맞춤

> 이 문서만 보고 이어서 작업할 수 있게 쓴 인수인계 문서입니다. 이전 대화 내용은 없습니다.
> 판: **1차 종료판** (1번째 작업 세션이 중단 조건에 도달해 작성, 2026-12-08)

## 1. 목표

'얹다' 편집기(사진 위에 글을 얹는 브라우저 편집기)에 **문구 자동 맞춤** 기능을 넣는다.
문구가 글상자를 넘으면 글자 크기를 줄여 최대 줄 수 안에 넣고, 가장 작은 크기에서도 넘치면 마지막 줄을 `…`로 줄인다.

핵심 계산은 `js/autofit.js`의 `fitText(text, options, measure)` → `{ fontSize, lines, truncated }`.

규칙 (검사 `tests/autofit.test.mjs`가 이 규칙을 확인한다):
1. 공백만 있거나 빈 문구 → `{ fontSize: maxSize, lines: [], truncated: false }`
2. 줄바꿈 규칙은 `js/textLayout.js`의 `wrapText`와 같다. 어절 단위로 나누고, 한 어절이 폭보다 길면 글자(그래핌) 단위로 나눈다. 사용자가 넣은 줄바꿈은 유지하고, 줄 끝 공백은 지운다. 다른 점은 폭을 `ctx.measureText` 대신 `measure(str, px)`로 잰다는 것이다.
3. `maxSize`부터 `step`(기본 1)씩 줄이면서 `minSize`까지 시도한다. 줄 수가 `maxLines` 이하이고 모든 줄이 `width` 이하인 **첫 크기**를 쓴다.
4. 어느 크기도 안 맞으면 `minSize`로 줄을 나눈 뒤 앞의 `maxLines`줄만 남긴다. 마지막 줄은 끝에서부터 글자(그래핌)를 하나씩 지우고 끝 공백을 없앤 뒤 `…`를 붙인다. `…`를 붙인 폭이 `width` 이하가 되는 가장 긴 형태를 쓰고, `truncated: true`로 돌려준다.
5. `maxLines`가 1보다 작으면 1로, `minSize`가 `maxSize`보다 크면 `maxSize`로 본다.
6. 이모지(ZWJ 조합 포함)는 나누거나 자를 때 중간에서 쪼개지 않는다.

## 2. 현재 상태

- 저장소: https://github.com/wjdtkdgns0926-create/eoda-autofit
- 구현 커밋: `258a31697da7cfe7b838ae94e03fbe392fd2ba50` (`fitText` 구현). 이 문서를 고친 커밋은 그 바로 다음 커밋이다(`git log -2`로 확인).
- 과제 3 '얹다' 기준 커밋 `32a8b0e69e9799b399935c7b879595ec8f322281`의 코드 위에 `js/autofit.js`만 바뀌었다.
- `js/autofit.js`: `fitText()` 구현 완료. 줄바꿈은 파일 안의 `wrapLines`(= `textLayout.js`의 `wrapText`와 같은 규칙, 폭만 `measure`로 잼)로 한다. 브라우저용으로 `window.Eonda.fitText`, `window.Eonda.fitWrapLines`를 내보낸다(`window.Eonda`가 먼저 있어야 붙는다).
- 검사: **10 / 10 통과**. FAIL: 없음
- 편집기 화면(`index.html`, `js/app.js`, `js/render.js`, `js/model.js`, `js/schema.js`)에는 **아직 연결하지 않았다**. 지금 화면 동작은 기준 커밋과 같다.

## 3. 실행 명령

필요한 것: Node.js 20 이상. 설치할 패키지는 없고, `package.json`도 없다.

```bash
git clone https://github.com/wjdtkdgns0926-create/eoda-autofit
cd eoda-autofit
node --version                          # v20 이상인지 확인
node --test tests/autofit.test.mjs      # 고정 검사 10개 실행
```

결과 끝의 `# pass N` / `# fail N`이 통과 수와 실패 수다.

화면 확인(선택): 저장소 폴더에서 `python3 -m http.server 8000`을 실행하고 http://localhost:8000 을 연다.

## 4. 통과 검사

T01~T10 전부 통과 (`node --test tests/autofit.test.mjs` → `# pass 10`, `# fail 0`, Node v22.23.5에서 확인)

- T01 짧은 문구는 최대 크기 그대로 한 줄
- T02 두 줄이면 들어가는 문구는 크기를 줄이지 않음
- T03 넘치는 문구는 최대 줄 수에 들어가는 가장 큰 크기로 줄임
- T04 최소 크기에서도 넘치면 최대 줄 수까지만 남기고 말줄임(…)
- T05 빈 문구·공백만 있는 문구는 줄 없이 최대 크기
- T06 엔터로 나눈 줄이 최대 줄 수보다 많으면 최소 크기 + 말줄임
- T07 띄어쓰기 없는 긴 주소는 글자 단위로 나눠 맞춤
- T08 말줄임할 때 ZWJ 이모지를 중간에서 자르지 않음
- T09 2,000자 문구도 최대 줄 수로 잘라 돌려줌
- T10 최소 크기 > 최대 크기면 최대 크기 하나만 시도

## 5. 남은 문제

- 실패하는 검사: 없음
- 편집기 화면에 아직 연결되지 않아 사용자는 기능을 쓸 수 없다.
- 화면 연결 부분은 자동 검사가 없다. 브라우저에서 직접 확인해야 한다.
- 알아둘 점: `wrapLines`는 `textLayout.js`의 `wrapText`를 복사한 것이다. 둘 중 하나의 줄바꿈 규칙을 바꾸면 다른 쪽도 같이 바꿔야 한다.

## 6. 다음 작업

다음 세션이 할 일: 편집기 화면에 연결한다.
1. `index.html`에서 `js/textLayout.js` 다음에 `js/autofit.js`를 불러온다.
2. 문구 레이어에 `autoFit: { enabled: false, maxLines: 2, minSize: 0.03 }`를 추가한다. 기본값은 `js/model.js`의 `createTextLayer`, 검사·저장은 `js/schema.js`에서 한다. (확인함: `fontSize`는 이미지 폭 W에 대한 비율이다. 기본값 0.07, `render.js`에서 `px = L.fontSize * W`. 따라서 `minSize: 0.03`도 비율이며, `fitText`에는 `maxSize = L.fontSize * W`, `minSize = autoFit.minSize * W`처럼 px로 바꿔 넘긴다. 이때 `step`은 기본 1px이다.)
3. 문구 설정 칸에 "글상자에 맞춤" 켜기/끄기와 최대 줄 수 입력을 둔다(`index.html`, `js/app.js`).
4. `js/render.js`의 `drawTextLayer`에서 맞춤이 켜져 있으면 `fitText`를 쓴다. 이때 `fontSize`를 최대 크기로, `measure`는 `ctx.font`를 그 크기로 바꾼 뒤 `ctx.measureText(str).width`로 잰다.
5. 꺼져 있으면 지금과 똑같이 그린다.
6. 매 단계 뒤 `node --test tests/autofit.test.mjs`가 계속 10/10인지 확인한다.

중단 조건(이전 세션과 같은 기준을 권장): 위 1~5를 마치고 커밋하면 멈춘다. 또는 작업 시간 40분이나 요청 15회 중 먼저 오는 때에 그 상태로 커밋하고 멈춘다. 멈출 때 이 문서의 7개 항목을 실제 상태에 맞게 고치고 커밋·푸시한다.

## 7. 변경 금지 범위

- `tests/` 안의 모든 파일: 검사 삭제, 조건 완화, 기대값 변경 금지
- 패키지 설치, `package.json`·lockfile 추가 금지
- AI 배경 제거(`js/ai.js`, `vendor/`), Gemini·로그인·OAuth 관련 코드와 `js/config.js`
- 자르기·펜·여러 이미지 기능, `samples/`, `docs/`, `fonts/`
- 비밀값(키·토큰·비밀번호)을 저장소에 넣지 않는다
