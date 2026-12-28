# 소비기한 OCR 자산

이 폴더는 `app.html`의 "사진으로 인식" 기능이 브라우저 안에서 사진의 날짜를 읽는 데 쓰는 로컬 자산이에요.
외부 서버로 사진을 보내지 않고, 이 폴더의 파일만 사용해요.

## 파일

- `tesseract.min.js`, `worker.min.js` — Tesseract.js 5.1.1 브라우저용 본체와 워커
- `tesseract-core-simd-lstm.wasm.js`, `tesseract-core-simd-lstm.wasm` — SIMD 지원 기기용 엔진
- `tesseract-core-lstm.wasm.js`, `tesseract-core-lstm.wasm` — SIMD 미지원 기기용 엔진
- `lang/eng.traineddata` — 영어 인식 데이터(tessdata_fast)
- `LICENSE-tesseract.js`, `LICENSE-core`, `LICENSE-tessdata` — 각 구성요소의 라이선스

`ocr.js`가 이 파일들을 불러와 날짜를 읽어요. 언어 데이터는 영어만 있어서 한국어 라벨은 읽지 않아요.
날짜 숫자만 찾고, 소비기한과 유통기한을 구분하지 않고 나온 날짜를 소비기한 후보로 봐요.

## 오프라인

`sw.js`가 이 파일들을 캐시해요. 한 번 앱을 열어 받은 뒤에는 오프라인에서도 OCR을 시도할 수 있어요.
캐시가 비면 다시 받아 와야 하므로, 첫 실행에는 인터넷이 필요해요.

## 조정

`ocr.js` 앞부분의 상수로 기준을 바꿀 수 있어요.

- `MIN_CONFIDENCE` — 날짜 후보를 못 찾았을 때 실패 문구로 넘길 기준(현재 60)
- `MAX_CANDIDATES` — 한 번에 보여 줄 최대 후보 수(현재 5)
- `prepareImage`의 `maxDimension`, `minDimension` — 사진 크기 제한과 확대 배율

사진을 너무 크게 잡으면 느려지고, 너무 작으면 작은 날짜 글씨를 놓치기 쉬워요.
