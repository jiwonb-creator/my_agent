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

  async function prepareImage(file, options = {}) {
    const maxDimension = options.maxDimension === undefined ? 2400 : options.maxDimension;
    const minDimension = options.minDimension === undefined ? 1200 : options.minDimension;
    const contrast = options.contrast === undefined ? 1.6 : options.contrast;
    const threshold = options.threshold === undefined ? null : options.threshold;
    const rotate = options.rotate || 0;

    let source = null;
    try {
      if (typeof createImageBitmap === 'function') {
        source = await createImageBitmap(file, { imageOrientation: 'from-image' });
      }
    } catch (error) {
      source = null;
    }

    if (!source) source = await loadImageFile(file);

    let working = source;
    if (rotate !== 0) {
      const radian = rotate * Math.PI / 180;
      const sin = Math.abs(Math.sin(radian));
      const cos = Math.abs(Math.cos(radian));
      const width = Math.round(source.width * cos + source.height * sin);
      const height = Math.round(source.width * sin + source.height * cos);
      const rotated = document.createElement('canvas');
      rotated.width = width;
      rotated.height = height;
      const context = rotated.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.translate(width / 2, height / 2);
      context.rotate(radian);
      context.drawImage(source, -source.width / 2, -source.height / 2);
      working = rotated;
    }

    const longSide = Math.max(working.width, working.height);
    const shortSide = Math.min(working.width, working.height);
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
    context.drawImage(working, 0, 0, width, height);

    if (typeof source.close === 'function') source.close();
    if (working !== source && typeof working.close === 'function') working.close();

    const imageData = context.getImageData(0, 0, width, height);
    const pixels = imageData.data;

    for (let index = 0; index < pixels.length; index += 4) {
      const gray = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
      const boosted = Math.min(255, Math.max(0, (gray - 128) * contrast + 128));
      const value = threshold === null ? boosted : (boosted >= threshold ? 255 : 0);
      pixels[index] = value;
      pixels[index + 1] = value;
      pixels[index + 2] = value;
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

  function startWorker(languages) {
    return Tesseract.createWorker(languages, 1, {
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
    });
  }

  function getWorker() {
    if (workerBroken) {
      return Promise.reject(new Error('ocr-unavailable'));
    }

    if (!workerPromise) {
      workerPromise = startWorker(['eng', 'kor'])
        .catch(() => startWorker('eng'))
        .catch((error) => {
          workerPromise = null;
          workerBroken = true;
          throw error;
        });
    }

    return workerPromise;
  }

  async function recognizePass(image, psm, languages) {
    const data = await Tesseract.recognize(image, languages, {
      workerPath: new URL('ocr/worker.min.js', BASE).href,
      corePath: OCR_ROOT,
      langPath: new URL('ocr/lang/', BASE).href,
      workerBlobURL: false,
      gzip: false,
      tessedit_pageseg_mode: String(psm)
    });
    return data.data || {};
  }

  function fail(reason, text, confidence, passes) {
    return { ok: false, reason, text: text || '', confidence: Number(confidence) || 0, dates: [], passes: passes || [] };
  }

  async function recognize(file) {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      return fail('unreadable');
    }

    try {
      const prepared = await prepareImage(file);
      const thresholded = await prepareImage(file, { threshold: 160 });
      const rotated = await prepareImage(file, { rotate: -5 });
      const highRes = await prepareImage(file, { maxDimension: 4000, minDimension: 0 });
      const passes = [
        { name: 'prepared', image: prepared, psm: 6 },
        { name: 'thresholded', image: thresholded, psm: 6 },
        { name: 'rotated', image: rotated, psm: 6 },
        { name: 'high-res', image: highRes, psm: 3 },
        { name: 'original', image: file, psm: 11 }
      ];
      const korPasses = [
        { name: 'kor-prepared', image: prepared, psm: 6 }
      ];
      const candidates = new Map();
      let bestText = '';
      let bestConfidence = -1;
      const passResults = [];

      const collect = (text, confidence) => {
        const extracted = extractDates(text, confidence);
        if (!extracted.ok) return;

        for (const date of extracted.dates) {
          const existing = candidates.get(date.value);
          if (existing) {
            existing.confidence = Math.max(existing.confidence, confidence);
            existing.ambiguous = existing.ambiguous && date.ambiguous;
          } else {
            candidates.set(date.value, Object.assign({}, date, { confidence: Math.max(confidence, date.confidence || 0) }));
          }
        }
      };

      for (const pass of passes) {
        const data = await recognizePass(pass.image, pass.psm, 'eng');
        const text = String(data.text || '');
        const confidence = Number(data.confidence || 0);

        passResults.push({
          name: pass.name,
          psm: pass.psm,
          languages: 'eng',
          size: pass.image.size,
          type: pass.image.type,
          textLength: text.length,
          confidence,
          text: text.slice(0, 200)
        });

        if (text.length > bestText.length) {
          bestText = text;
          bestConfidence = confidence;
        }

        collect(text, confidence);
      }

      if (candidates.size === 0) {
        for (const pass of korPasses) {
          const data = await recognizePass(pass.image, pass.psm, 'kor');
          const text = String(data.text || '');
          const confidence = Number(data.confidence || 0);

          passResults.push({
            name: pass.name,
            psm: pass.psm,
            languages: 'kor',
            size: pass.image.size,
            type: pass.image.type,
            textLength: text.length,
            confidence,
            text: text.slice(0, 200)
          });

          if (text.length > bestText.length) {
            bestText = text;
            bestConfidence = confidence;
          }

          collect(text, confidence);
        }
      }

      if (candidates.size > 0) {
        const list = [...candidates.values()].sort((a, b) => a.value.localeCompare(b.value));
        const unambiguous = list.filter((date) => !date.ambiguous);
        const pool = unambiguous.length ? unambiguous : list;
        return {
          ok: true,
          text: bestText,
          confidence: bestConfidence,
          passes: passResults,
          dates: list,
          chosen: pool[pool.length - 1],
          ambiguous: list.some((date) => date.ambiguous)
        };
      }

      if (bestText.trim()) {
        return bestConfidence >= MIN_CONFIDENCE
          ? fail('no-date', bestText, bestConfidence, passResults)
          : fail('low-confidence', bestText, bestConfidence, passResults);
      }
      return fail('empty', '', 0, passResults);
    } catch (error) {
      workerPromise = null;
      workerBroken = true;
      return fail('unreadable', error && error.message ? String(error.message) : '', 0, passResults);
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
