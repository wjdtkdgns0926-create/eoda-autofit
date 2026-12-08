/* 얹다 — 설정
 * 여기 있는 값은 모두 공개돼도 되는 값이다 (비밀번호·API 키 아님).
 *
 * googleClientId: Google 로그인으로 Gemini를 쓰려면 Google Cloud 콘솔에서 만든
 *   "OAuth 2.0 클라이언트 ID(웹 애플리케이션)"를 넣는다. 비워 두면 Gemini 기능은 숨겨지고,
 *   나머지 기능(브라우저 안 AI 포함)은 그대로 쓸 수 있다. 설정 방법은 README 참고.
 *   클라이언트 ID는 브라우저에 노출되도록 설계된 공개 식별자라 비밀값이 아니다.
 */
window.EONDA_CONFIG = {
  googleClientId: '',
  googleScopes: [
    'https://www.googleapis.com/auth/cloud-platform',
    'https://www.googleapis.com/auth/generative-language.retriever'
  ],
  geminiEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models/',
  geminiTextModel: 'gemini-flash-latest',
  geminiImageModel: 'gemini-3.1-flash-image',

  // 브라우저 안 AI(MediaPipe 대화형 분할) 모델. 엔진(wasm)은 vendor/mediapipe에 들어 있다.
  segmenterModelUrl: 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter_v2/magic_touch/int8/1/interactive_segmentation.task'
};
