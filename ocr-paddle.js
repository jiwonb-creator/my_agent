(() => {
  'use strict';

  const MODEL_CONFIG = {
    detName: 'PP-OCRv5_mobile_det',
    recName: 'korean_PP-OCRv5_mobile_rec',
    detUrl: 'ocr-paddle/models/det.tar',
    recUrl: 'ocr-paddle/models/rec.tar',
    wasmPaths: new URL('ocr-paddle/vendor/onnxruntime-web/', window.location.href).href
  };

  const MAX_LONG_SIDE = 640;
  const LOAD_MESSAGE = '처음 한 번만 준비하고 있어요. 조금 걸릴 수 있어요.';

  let paddleOcr = null;
  let paddleLoadError = null;
  let paddleLoadPromise = null;

  const loadStatusEl = (() => {
    let el = document.getElementById('paddle-load-status');
    if (!el) {
      el = document.createElement('div');
      el.id = 'paddle-load-status';
      el.style.cssText = 'display:none;position:fixed;bottom:0;left:0;right:0;padding:10px 16px;background:#2f6f5e;color:#fff;font-size:14px;font-weight:700;z-index:9999;text-align:center;box-sizing:border-box;';
      document.body.appendChild(el);
    }
    return el;
  })();

  function setLoadStatus(message, warn = false) {
    loadStatusEl.style.display = 'block';
    loadStatusEl.textContent = message;
    loadStatusEl.style.background = warn ? '#a3322a' : '#2f6f5e';
  }

  function clearLoadStatus() {
    loadStatusEl.style.display = 'none';
    loadStatusEl.textContent = '';
  }

  function fail(reason, text, confidence, passes) {
    return {
      ok: false,
      reason,
      text: text || '',
      confidence: Number(confidence) || 0,
      dates: [],
      passes: passes || [],
      chosen: null,
      uncertain: false,
      ambiguous: false
    };
  }

  function blobToCanvas(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        image.onload = null;
        resolve(canvas);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('이미지 디코딩 실패'));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('캔버스 인코딩 실패'));
      }, 'image/jpeg', 0.92);
    });
  }

  function resizeCanvasToMaxLongSide(canvas, maxSide) {
    const longSide = Math.max(canvas.width, canvas.height);
    if (longSide <= maxSide) return canvas;
    const scale = maxSide / longSide;
    const dstW = Math.max(1, Math.round(canvas.width * scale));
    const dstH = Math.max(1, Math.round(canvas.height * scale));
    const dst = document.createElement('canvas');
    dst.width = dstW;
    dst.height = dstH;
    dst.getContext('2d').drawImage(canvas, 0, 0, dstW, dstH);
    return dst;
  }

  function softenCanvas(canvas, side) {
    const k = Math.min(1, side / Math.max(canvas.width, canvas.height));
    const dst = document.createElement('canvas');
    dst.width = Math.max(1, Math.round(canvas.width * k));
    dst.height = Math.max(1, Math.round(canvas.height * k));
    const ctx = dst.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'blur(' + (side / 320).toFixed(2) + 'px) contrast(1.6)';
    ctx.drawImage(canvas, 0, 0, dst.width, dst.height);
    return dst;
  }

  function orientationsFor(width, height) {
    return width < height ? [0, 90, 270] : [0];
  }

  function rotateCanvas(canvas, degrees) {
    if (degrees === 0) return canvas;
    const swap = degrees === 90 || degrees === 270;
    const width = swap ? canvas.height : canvas.width;
    const height = swap ? canvas.width : canvas.height;
    const rotated = document.createElement('canvas');
    rotated.width = width;
    rotated.height = height;
    const ctx = rotated.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    ctx.rotate((degrees * Math.PI) / 180);
    ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return rotated;
  }

  const scripts = new Map();
  function loadScript(src) {
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = resolve;
        el.onerror = () => { el.remove(); scripts.delete(src); reject(new Error('불러오기 실패: ' + src)); };
        document.head.appendChild(el);
      }));
    }
    return scripts.get(src);
  }

  async function loadPaddleModule() {
    if (paddleOcr) return paddleOcr;

    if (!paddleLoadPromise) {
      paddleLoadPromise = (async () => {
        setLoadStatus(LOAD_MESSAGE);
        try {
          await loadScript('ocr-paddle/vendor/opencv-js/dist/opencv.js');
          await loadScript('ocr-paddle/vendor/clipper-lib/clipper.js');
          const module = await import('@paddleocr/paddleocr-js');
          const PaddleOCR = module.default || module.PaddleOCR;
          if (!PaddleOCR) throw new Error('PaddleOCR 진입점을 찾지 못했습니다.');

          paddleOcr = await PaddleOCR.create({
            textDetectionModelName: MODEL_CONFIG.detName,
            textDetectionModelAsset: { url: MODEL_CONFIG.detUrl },
            textRecognitionModelName: MODEL_CONFIG.recName,
            textRecognitionModelAsset: { url: MODEL_CONFIG.recUrl },
            ortOptions: {
              backend: 'wasm',
              numThreads: 1,
              wasmPaths: MODEL_CONFIG.wasmPaths
            }
          });
          clearLoadStatus();
          return paddleOcr;
        } catch (error) {
          paddleLoadError = error && error.message ? error.message : String(error);
          paddleLoadPromise = null;
          clearLoadStatus();
          throw error;
        }
      })();
    }
    return paddleLoadPromise;
  }

  async function recognize(file) {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      return fail('unreadable');
    }

    let paddleOcrInstance;
    try {
      paddleOcrInstance = await loadPaddleModule();
    } catch (error) {
      return {
        ok: false,
        reason: 'paddle-unavailable',
        text: '',
        confidence: 0,
        dates: [],
        passes: [],
        chosen: null,
        uncertain: false,
        ambiguous: false
      };
    }

    const passes = [];

    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      let working = document.createElement('canvas');
      working.width = bitmap.width;
      working.height = bitmap.height;
      working.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();

      // 점으로 찍힌 글자는 작고 살짝 흐리게 만들면 점이 이어져 잘 읽힌다.
      const VARIANTS = [{ side: MAX_LONG_SIDE }, { side: 240, blur: true }, { side: 160, blur: true }];
      let bestAttempt = null;
      let retried = false;
      for (const variant of VARIANTS) {
        const screen = variant.blur ? softenCanvas(working, variant.side) : resizeCanvasToMaxLongSide(working, variant.side);
        const angles = orientationsFor(screen.width, screen.height);

        for (const angle of angles) {
          const rotated = angle === 0 ? screen : rotateCanvas(screen, angle);

          const output = await paddleOcrInstance.predict(rotated);
          const first = output && output[0] ? output[0] : null;
          const items = (first && first.items ? first.items : [])
            .map((item) => ({
              text: String(item && item.text != null ? item.text : ''),
              score: Number(item && item.score != null ? item.score : 0)
            }))
            .filter((item) => item.text.length > 0);

          const text = items.map((item) => item.text).join('\n');
          const totalScore = items.reduce((sum, item) => sum + item.score, 0);
          const avgScore = items.length ? totalScore / items.length : 0;

          const parsed = window.FridgeOcr.extractDates(text, avgScore, null, { allowMissingYear: true });

          passes.push({
            name: 'paddle-b-' + angle + 'deg',
            angle,
            languages: 'paddle',
            size: { width: rotated.width, height: rotated.height },
            type: 'image/jpeg',
            textLength: text.length,
            confidence: avgScore,
            totalScore,
            text: text.slice(0, 500)
          });

          if (parsed && parsed.ok && (!bestAttempt || totalScore > bestAttempt.totalScore)) {
            bestAttempt = { angle, items, text, totalScore, avgScore, parsed };
          }
        }

        if (bestAttempt) { retried = Boolean(variant.blur); break; }
      }

      if (bestAttempt) {
        const list = bestAttempt.parsed.dates || [];
        const chosenDate = bestAttempt.parsed.chosen || null;

        const read = (t) => {
          const r = window.FridgeOcr.extractDates(t, 0, null, { allowMissingYear: true });
          return r.ok ? r.dates.map((d) => d.value) : [];
        };
        const uncertain = retried || list.length >= 2 || list.some((d) => d.yearGuessed)
          || !bestAttempt.items.some((item) => item.score >= 0.95 && read(item.text).includes(chosenDate.value));

        return {
          ok: true,
          text: bestAttempt.text.slice(0, 500),
          confidence: bestAttempt.avgScore || 0,
          passes,
          dates: list,
          chosen: chosenDate
            ? { value: chosenDate.value, confidence: chosenDate.confidence, ambiguous: chosenDate.ambiguous }
            : null,
          uncertain,
          ambiguous: list.some((d) => d.ambiguous)
        };
      }

      return fail('no-date', '', 0, passes);
    } catch (error) {
      return fail('unreadable', error && error.message ? error.message : String(error), 0, passes);
    }
  }

  window.FridgePaddleOcr = {
    recognize,
    get _paddleReady() {
      return paddleLoadPromise;
    }
  };
})();
