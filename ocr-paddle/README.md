# PaddleOCR 소비기한 인식 테스트 자산

이 폴더는 `ocr-paddle-test.html`에서 쓰는 PaddleOCR 런타임·모델·라이선스 자산입니다.
앱 본체(`ocr.js`, `app.html`, `sw.js`, `ocr-crop-test.html`)는 수정하지 않았습니다.
테스트 페이지는 루트의 기존 `ocr.js`를 불러 자르기와 `FridgeOcr.extractDates()`를 그대로 사용합니다.
PaddleOCR의 모델·런타임은 모두 `ocr-paddle/` 안에 있고, 실행 중 CDN을 쓰지 않습니다.

## 1. 구성 파일

| 경로 | 크기 | 버전·출처 | 라이선스 | 비고 |
|---|---:|---|---|---|
| `ocr-paddle-test.html` (루트) | 34,677 B | 테스트 페이지 | 프로젝트 자체 | A/B/C 측정, 네트워크 기록 |
| `vendor/paddleocr-js/dist/index.js` | 81,588 B | `@paddleocr/paddleocr-js` 0.4.2 | Apache-2.0 | 메인 스레드 SDK 진입점 |
| `vendor/paddleocr-js/dist/index.mjs` | 81,588 B | 같은 버전 원본 | Apache-2.0 | ESM 원본(참조용) |
| `vendor/opencv-js/dist/opencv.js` | 10,378,215 B | `@techstark/opencv-js` 4.10.0-release.1 | Apache-2.0 | 이미지 전처리 |
| `vendor/clipper-lib/clipper.js` | 203,786 B | `clipper-lib` 6.4.2 | BSL-1.0 | 다각형 처리 |
| `vendor/js-yaml/dist/js-yaml.js` | 104,951 B | `js-yaml` 4.3.3 | MIT | 모델 설정 파싱 |
| `vendor/js-yaml/dist/js-yaml.mjs` | 104,951 B | 같은 버전 원본 | MIT | ESM 원본(참조용) |
| `vendor/onnxruntime-web/ort.wasm.min.js` | 53,724 B | `onnxruntime-web` 1.31.1 | MIT | 메인 진입점 |
| `vendor/onnxruntime-web/ort.wasm.min.mjs` | 53,725 B | 같은 버전 원본 | MIT | ESM 원본(참조용) |
| `vendor/onnxruntime-web/ort-wasm-simd-threaded.js` | 24,738 B | 같은 버전 | MIT | 워셔 로더 |
| `vendor/onnxruntime-web/ort-wasm-simd-threaded.mjs` | 24,738 B | 같은 버전 원본 | MIT | ESM 원본(참조용) |
| `vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm` | 14,848,852 B | 같은 버전 | MIT | WebAssembly 바이너리 |
| `vendor/shims/opencv.js` | 26 B | 로컬 shim | 프로젝트 자체 | `window.cv`를 기본 export |
| `vendor/shims/clipper.js` | 34 B | 로컬 shim | 프로젝트 자체 | `window.ClipperLib`를 기본 export |
| `models/rec.tar` | 13,527,040 B | `korean_PP-OCRv5_mobile_rec` | Apache-2.0 | 인식 모델+설정, ustar |
| `models/det.tar` | 4,833,280 B | `PP-OCRv5_mobile_det` | Apache-2.0 | 검출 모델+설정, ustar |
| `licenses/PaddleOCR-LICENSE.txt` | 11,376 B | PaddleOCR / PaddleOCR.js | Apache-2.0 | 모델과 SDK에 적용 |
| `licenses/opencv-js-LICENSE.txt` | 11,357 B | OpenCV.js | Apache-2.0 | 전처리 라이브러리 |
| `licenses/clipper-lib-LICENSE.txt` | 1,338 B | Clipper | BSL-1.0 | 다각형 처리 |
| `licenses/js-yaml-LICENSE.txt` | 1,084 B | js-yaml | MIT | YAML 파싱 |
| `licenses/onnxruntime-web-LICENSE.txt` | 1,073 B | onnxruntime-web | MIT | 추론 런타임 |

`ocr-paddle/`의 실제 용량은 약 43MB(디스크 기준)입니다. 테스트 페이지는 별도 34,677 B이고,
테스트 사진은 `../test-photos/`를 그대로 읽으므로 복사하지 않았습니다. 테스트 사진은 기존 프로젝트 자산입니다.

### `.mjs`와 `.js` 사본

로컬 서버가 `.mjs`를 JavaScript MIME 없이 반환해서, 페이지는 `.js` 사본을 import map으로 사용합니다.
`index.js`/`index.mjs`, `js-yaml.js`/`.mjs`, `ort-wasm-simd-threaded.js`/`.mjs`는 같은 내용입니다.
`ort.wasm.min.js`는 로더 파일명을 `.mjs`에서 `.js`로 바꾼 사본이라 원본 `.mjs`보다 1바이트 짧습니다.
모델 tar와 wasm 바이너리는 `.mjs`/`.js` 사본이 아니라 실제 실행 파일입니다.

## 2. 모델 tar

| 파일 | 크기 | 내용 | `model_name` | inference.onnx SHA-256 | tar SHA-256 |
|---|---:|---|---|---|---|
| `models/rec.tar` | 13,527,040 B | `inference.onnx` 13,418,787 B + `inference.yml` 96,039 B | `korean_PP-OCRv5_mobile_rec` | `92f0b7785e64fc9090106a241cf4c1eb97472824558272751b88a2a4476d3a08` | `d7cc217bd7c94b5ca877d8bdfd076d77be03bd5b033684cde046b5bf0871f71e` |
| `models/det.tar` | 4,833,280 B | `inference.onnx` 4,826,518 B + `inference.yml` 903 B | `PP-OCRv5_mobile_det` | `a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d` | `55eb4674f36c5d60e5d85361c4036f3ec6151494eefeef84bc7aaf0ad3d0f94c` |

두 tar 모두 압축하지 않은 ustar 형식이고, 엔트리 이름이 `inference.onnx`와 `inference.yml`입니다.
`model_name`은 SDK에 넘기는 이름과 같습니다.

## 3. SDK와 런타임 설정

- `textDetectionModelName: PP-OCRv5_mobile_det`, `textDetectionModelAsset.url: ocr-paddle/models/det.tar`
- `textRecognitionModelName: korean_PP-OCRv5_mobile_rec`, `textRecognitionModelAsset.url: ocr-paddle/models/rec.tar`
- `ortOptions.backend: "wasm"`, `ortOptions.numThreads: 1`
- `ortOptions.wasmPaths`는 페이지 실행 위치를 기준으로 한 로컬 절대 경로입니다.
- 메인 스레드에서 실행하며, SDK의 11.3MB 워커 번들은 포함하지 않았습니다.
- 모델과 런타임은 로컬 HTTP로 읽고, 실행 중 외부 주소로 나가는 요청은 없습니다.
- 페이지는 `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `performance` 리소스 기록을 모두 확인합니다.
  `data:`/`blob:`은 네트워크 요청이 아닌 로컬 데이터로 취급합니다. 전체 70회 실행에서 기록 19건, 외부 0건이었습니다.

## 4. 시험 방법

- A: 잘린 사진 + 인식 모델만 (`recModel.predict`)
- B: 잘린 사진 + 위치 찾기 + 인식 (`ocr.predict`)
- C: 사진 전체 + 위치 찾기 + 인식 (참고용)
- A/B는 14장 × 딱 맞게/여유 있게 = 28회씩, C는 14회입니다. 총 70회입니다.
- 날짜 변환은 `FridgeOcr.extractDates()`를 직접 호출합니다. 정답과 파일명은 평가용 표에만 있고, 모델 호출에는 이미지 입력만 전달합니다.
- 회전 규칙: 입력이 세로(가로 < 세로)이면 0° → 90° → 270°를 모두 시도합니다.
  날짜가 있는 회전 중 인식 점수 합계가 가장 높은 회전을 고르고, 동률이면 작은 각도를 고릅니다.
  날짜가 없으면 점수 합계가 가장 높은 회전의 결과를 ‘못 찾음’으로 기록합니다.
  이 선택은 입력 크기와 OCR 점수만 사용하며 정답을 보지 않습니다.
- test-07.png를 먼저 끝까지 실행한 뒤 전체를 실행합니다. 같은 문제가 3번 발생하면 실행을 멈추고 원인을 로그에 남깁니다.
- 틀린 날짜와 못 찾은 날짜는 읽은 글자 원문과 항목별 점수를 표에 남깁니다.
- Tesseract 기준선은 같은 컴퓨터에서 `ocr-crop-test.html`을 다시 실행해 측정했습니다.

## 5. 결과

### PaddleOCR

| 조건 | 측정 | 맞음 | 틀림 | 못 찾음 | 장당 평균 |
|---|---:|---:|---:|---:|---:|
| A · 잘린 사진 + 인식만 · 딱 맞게 | 14 | 9 | 1 | 4 | 100 ms |
| A · 잘린 사진 + 인식만 · 여유 있게 | 14 | 2 | 1 | 11 | 107 ms |
| B · 잘린 사진 + 검출+인식 · 딱 맞게 | 14 | 10 | 1 | 3 | 201 ms |
| B · 잘린 사진 + 검출+인식 · 여유 있게 | 14 | 10 | 0 | 4 | 468 ms |
| A + B 합계 | 56 | 31 | 3 | 22 | 219 ms |
| C · 전체 + 검출+인식 · 참고용 | 14 | 9 | 0 | 5 | 9,105 ms |
| 전체 | 70 | 40 | 3 | 27 | 1,996 ms |

### Tesseract 기준선(같은 컴퓨터 재실행)

| 자르기 | 측정 | 맞음 | 틀림 | 못 찾음 | 장당 평균 |
|---|---:|---:|---:|---:|---:|
| 딱 맞게 | 14 | 4 | 0 | 10 | 695 ms |
| 여유 있게 | 14 | 4 | 1 | 9 | 1,763 ms |
| 전체 | 28 | 8 | 1 | 19 | 1,229 ms |

### A/B 비교

| 비교 | Paddle 맞음/틀림/못 찾음 | Tesseract 맞음/틀림/못 찾음 | Paddle 평균 |
|---|---|---|---|
| A 딱 맞게 vs Tesseract 딱 맞게 | 9/1/4 | 4/0/10 | 100 ms |
| A 여유 있게 vs Tesseract 여유 있게 | 2/1/11 | 4/1/9 | 107 ms |
| B 딱 맞게 vs Tesseract 딱 맞게 | 10/1/3 | 4/0/10 | 201 ms |
| B 여유 있게 vs Tesseract 여유 있게 | 10/0/4 | 4/1/9 | 468 ms |

B가 가장 안정적입니다. B는 맞음이 많고 못 찾음이 적으며, 특히 여유 있게에서 틀림이 0입니다.
A는 딱 맞게에서 빠르지만 결과가 갈리고, 여유 있게에서는 Tesseract보다 못 찾음이 많습니다.
C는 전체 사진을 읽는 참고용이며 평균 9.1초로 앱 실시간 적용에는 느립니다. C의 느림은 큰 사진에서 회전까지 시도한 영향이 큽니다.

Paddle에서 틀린 날짜의 원문/점수는 다음과 같습니다.

- A `test-04.jpg` 여유 있게: 선택 `2026-07-01`, 원문 `-7.01.26`, 점수 `0.607`
- A `test-05.jpg` 딱 맞게: 선택 `2027-12-04`, 원문 `"2027.12.4지-4`, 점수 `0.834`
- B `test-10.jpg` 딱 맞게: 선택 `2027-02-01`, 원문 `2B27.02.01까지`, 점수 `0.937`

전체 70회의 사진별 원문/점수는 `ocr-paddle-test.html`의 ‘사진별 결과’ 표에 있습니다.
Tesseract 재실행의 여유 있게는 사용자께서 주신 3/2/9와 달리 실제 4/1/9로 나왔습니다.
이는 같은 컴퓨터에서 다시 실행한 현재 `ocr.js` 결과이며, 억지로 맞추지 않은 값입니다.
Tesseract의 첫 측정 1,086ms에는 워커 준비 시간이 포함됩니다. Paddle의 첫 로딩 568ms는 모델·런타임 초기화 시간입니다.

## 6. 실행과 주의

- 로컬 HTTP 서버에서 열어 주세요. `file://`에서는 SDK와 fetch가 동작하지 않습니다.
- `ocr-paddle-test.html`에서 `test-07 먼저 실행`을 눌러 확인한 뒤 `전체 실행`을 누릅니다.
- Tesseract 기준선은 `ocr-crop-test.html`을 열면 자동으로 다시 실행됩니다.
- `.mjs` 원본은 보관했지만, 현재 페이지는 로컬 서버 MIME 문제로 `.js` 사본을 사용합니다.
  서버를 `.mjs`도 JavaScript로 서빙하도록 바꿀 수 있으면 import map을 `.mjs`로 바꿔도 됩니다.
- 테스트는 `../test-photos/`의 기존 사진을 읽습니다. 사진을 `ocr-paddle/`에 복사하지 않았으므로
  추가 용량 43MB에는 테스트 사진이 포함되지 않습니다.
