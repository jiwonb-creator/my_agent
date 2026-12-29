(() => {
  'use strict';

  const BASE = new URL('./', document.baseURI).href;
  const OCR_ROOT = new URL('ocr/', BASE).href;
  const MIN_CONFIDENCE = 60;
  const MAX_CANDIDATES = 5;
  const SEP = '[.\\/\\-–—]';

  const PATTERNS = [
    { order: 'ymd4', re: new RegExp('(?<!\\d)(\\d{4})' + SEP + '(\\d{1,2})' + SEP + '(\\d{1,2})(?!\\d)', 'g') },
    { order: 'ymd2', re: new RegExp('(?<!\\d)(\\d{2})' + SEP + '(\\d{1,2})' + SEP + '(\\d{1,2})(?!\\d)', 'g') },
    { order: 'dmy4', re: new RegExp('(?<!\\d)(\\d{1,2})' + SEP + '(\\d{1,2})' + SEP + '(\\d{4})(?!\\d)', 'g') },
    { order: 'dmy2', re: new RegExp('(?<!\\d)(\\d{1,2})' + SEP + '(\\d{1,2})' + SEP + '(\\d{2})(?!\\d)', 'g') }
  ];

  let workerPromise = null;
  let workerBroken = false;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function toIso(year, month, day) {
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      return null;
    }
    return year + '-' + pad2(month) + '-' + pad2(day);
  }

  function expandYear(value) {
    if (value >= 100) return value;
    return value <= 68 ? 2000 + value : 1900 + value;
  }

  function interpretationsFor(parts) {
    const a = parts[0];
    const b = parts[1];
    const c = parts[2];

    const options = [
      { year: expandYear(a), month: b, day: c },
      { year: expandYear(c), month: a, day: b },
      { year: expandYear(c), month: b, day: a }
    ];

    return options
      .filter((option) => option.year >= 1900)
      .map((option) => toIso(option.year, option.month, option.day))
      .filter(Boolean);
  }

  function collectSpans(text) {
    const found = [];

    PATTERNS.forEach(({ re }) => {
      re.lastIndex = 0;
      let match = null;
      while ((match = re.exec(text)) !== null) {
        found.push({
          index: match.index,
          end: match.index + match[0].length,
          parts: match.slice(1).map(Number)
        });
      }
    });

    const unique = new Map();
    found.forEach((match) => {
      const key = match.index + ':' + match.parts.join(',');
      if (!unique.has(key)) unique.set(key, match);
    });

    return [...unique.values()].sort((a, b) => a.index - b.index || b.end - a.index);
  }

  function isRangeGap(text, end, start) {
    const gap = text.slice(end, start);
    return /^\s*(?:(?:~|∼|–|—|부터|까지)\s*|-\s*|\s-\s)\s*$/.test(gap);
  }

  function rangeMatches(matches, text) {
    if (matches.length < 2) return matches;

    const kept = [];
    matches.forEach((match, index) => {
      if (index > 0 && isRangeGap(text, matches[index - 1].end, match.index)) {
        kept.pop();
      }
      kept.push(match);
    });

    return kept;
  }

  function extractDates(text, confidence) {
    const spans = rangeMatches(collectSpans(text), text);
    const dates = new Map();

    spans.forEach((span) => {
      const values = [...new Set(interpretationsFor(span.parts))];

      values.forEach((value) => {
        if (dates.has(value)) return;
        dates.set(value, {
          value,
          confidence,
          index: span.index,
          ambiguous: values.length > 1
        });
      });
    });

    const list = [...dates.values()].sort((a, b) => a.value.localeCompare(b.value));
    const unambiguous = list.filter((date) => !date.ambiguous);
    const pool = unambiguous.length ? unambiguous : list;

    if (list.length === 0) return { ok: false, reason: 'no-date', text, confidence, dates: [] };
    if (list.length > MAX_CANDIDATES) return { ok: false, reason: 'too-many', text, confidence, dates: list.slice(0, MAX_CANDIDATES) };

    return {
      ok: true,
      text,
      confidence,
      dates: list,
      chosen: pool[pool.length - 1],
      ambiguous: list.some((date) => date.ambiguous)
    };
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('image-load'));
      };
      image.src = url;
    });
  }

  async function prepareImage(file) {
    const maxDimension = 2400;
    const minDimension = 1200;

    let source = null;
    try {
      if (typeof createImageBitmap === 'function') {
        source = await createImageBitmap(file, { imageOrientation: 'from-image' });
      }
    } catch (error) {
      source = null;
    }

    if (!source) source = await loadImageFile(file);

    const longSide = Math.max(source.width, source.height);
    const shortSide = Math.min(source.width, source.height);
    const scale = Math.min(
      4,
      Math.max(1, Math.min(maxDimension / longSide, minDimension / shortSide))
    );

    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);

    if (typeof source.close === 'function') source.close();

    const imageData = context.getImageData(0, 0, width, height);
    const pixels = imageData.data;

    for (let index = 0; index < pixels.length; index += 4) {
      const gray = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
      const boosted = Math.min(255, Math.max(0, (gray - 128) * 1.6 + 128));
      pixels[index] = boosted;
      pixels[index + 1] = boosted;
      pixels[index + 2] = boosted;
    }

    context.putImageData(imageData, 0, 0);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('image-encode'));
      }, 'image/jpeg', 0.92);
    });
  }

  async function cropToFile(file, sourceRect) {
    const bitmap = await loadBitmap(file);
    const sx = Math.min(Math.max(0, Math.round(sourceRect.left)), bitmap.width);
    const sy = Math.min(Math.max(0, Math.round(sourceRect.top)), bitmap.height);
    const sw = Math.min(Math.max(1, Math.round(sourceRect.width)), bitmap.width - sx);
    const sh = Math.min(Math.max(1, Math.round(sourceRect.height)), bitmap.height - sy);
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    if (typeof bitmap.close === 'function') bitmap.close();
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('crop-encode'));
      }, 'image/jpeg', 0.92);
    });
  }

  async function loadBitmap(file) {
    try {
      if (typeof createImageBitmap === 'function') {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      }
    } catch (error) {
      // 파일 로더로 넘어감
    }

    return await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('image-load'));
      };
      image.src = url;
    });
  }

  function getWorker() {
    if (workerBroken) {
      return Promise.reject(new Error('ocr-unavailable'));
    }

    if (!workerPromise) {
      workerPromise = Tesseract.createWorker('eng', 1, {
        workerPath: new URL('ocr/worker.min.js', BASE).href,
        corePath: OCR_ROOT,
        langPath: new URL('ocr/lang/', BASE).href,
        workerBlobURL: false,
        gzip: false,
        logger: () => {}
}).then(async (worker) => {
        await worker.setParameters({
          tessedit_pageseg_mode: '6'
        });
        return worker;
      }).catch((error) => {
        workerPromise = null;
        workerBroken = true;
        throw error;
      });
    }

    return workerPromise;
  }

  function fail(reason, text, confidence) {
    return { ok: false, reason, text: text || '', confidence: Number(confidence) || 0, dates: [] };
  }

  async function recognize(file) {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      return fail('unreadable');
    }

    try {
      const prepared = await prepareImage(file);
      const worker = await getWorker();
      const result = await worker.recognize(prepared);
      const data = result.data || {};
      const text = String(data.text || '');
      const confidence = Number(data.confidence);

      if (!text.trim()) return fail('empty', 'image:' + prepared.size + ' type:' + prepared.type, confidence);

      const extracted = extractDates(text, confidence);
      if (extracted.ok) return extracted;
      if (extracted.reason === 'no-date' && Number.isFinite(confidence) && confidence >= MIN_CONFIDENCE) {
        return fail('no-date', text, confidence);
      }
      return fail('low-confidence', text, confidence);
    } catch (error) {
      workerPromise = null;
      workerBroken = true;
      return fail('unreadable', error && error.message ? String(error.message) : '', 0);
    }
  }

  window.FridgeOcr = {
    recognize,
    extractDates,
    cropToFile,
    get _workerPromise() {
      return workerPromise;
    }
  };
})();
