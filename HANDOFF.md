# HANDOFF — 얹다 문구 자동 맞춤

> 이 문서만 보고 이어서 작업할 수 있게 쓴 인수인계 문서입니다. 이전 대화 내용은 없습니다.
> 판: **시작판** (작업 시작 전 준비 단계에서 작성)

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
- 버전 ID: 이 문서가 들어간 **시작 커밋** (`git log -1`로 확인)
- 과제 3 '얹다' 기준 커밋 `32a8b0e69e9799b399935c7b879595ec8f322281`의 코드를 그대로 복사한 상태
- `js/autofit.js`: 틀만 있다. `fitText()`를 부르면 "아직 구현되지 않았습니다" 오류가 난다.
- 검사: **0 / 10 통과**. FAIL: T01~T10 전부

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

없음.

## 5. 남은 문제

- 처음 실패하는 검사: **T01** (`fitText` 미구현)
- T01~T10 전부 실패

## 6. 다음 작업

이번 세션의 범위와 중단 조건:
1. `js/autofit.js`의 `fitText()`를 위 "목표"의 규칙대로 구현해서 **T01~T05**를 통과시킨다. T06~T10도 함께 통과되면 그대로 둔다.
2. **중단 조건:** T01~T05 통과 후 커밋하면 멈춘다. 또는 작업 시간 40분이나 요청 15회 중 먼저 오는 때에 그 상태로 커밋하고 멈춘다.
3. 멈출 때 이 문서의 7개 항목을 실제 상태에 맞게 고친다. 판 표시, 현재 상태(커밋 해시, 통과 수, FAIL ID), 통과 검사, 남은 문제, 다음 작업을 고치고 커밋·푸시한다.

그다음 세션이 할 일 (이번 세션은 하지 않음):
- 남은 검사를 모두 통과시킨다.
- 편집기 화면에 연결한다.
  - `index.html`에서 `js/textLayout.js` 다음에 `js/autofit.js`를 불러온다.
  - 문구 레이어에 `autoFit: { enabled: false, maxLines: 2, minSize: 0.03 }`를 추가한다. 기본값은 `js/model.js`의 `createTextLayer`, 검사·저장은 `js/schema.js`에서 한다.
  - 문구 설정 칸에 "글상자에 맞춤" 켜기/끄기와 최대 줄 수 입력을 둔다(`index.html`, `js/app.js`).
  - `js/render.js`의 `drawTextLayer`에서 맞춤이 켜져 있으면 `fitText`를 쓴다. 이때 `fontSize`를 최대 크기로, `measure`는 `ctx.font`를 그 크기로 바꾼 뒤 `ctx.measureText(str).width`로 잰다.
  - 꺼져 있으면 지금과 똑같이 그린다.

## 7. 변경 금지 범위

- `tests/` 안의 모든 파일: 검사 삭제, 조건 완화, 기대값 변경 금지
- 패키지 설치, `package.json`·lockfile 추가 금지
- AI 배경 제거(`js/ai.js`, `vendor/`), Gemini·로그인·OAuth 관련 코드와 `js/config.js`
- 자르기·펜·여러 이미지 기능, `samples/`, `docs/`, `fonts/`
- 비밀값(키·토큰·비밀번호)을 저장소에 넣지 않는다
