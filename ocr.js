(() => {
  'use strict';

  const BASE = new URL('./', document.baseURI).href;
  const OCR_ROOT = new URL('ocr/', BASE).href;
  const MIN_CONFIDENCE = 60;
  const MAX_CANDIDATES = 5;
  const MIN_YEAR_OFFSET = -5;
  const MAX_YEAR_OFFSET = 10;
  const SEP = '(?:\\s*(?:[.\\/\\-–—]|년|월|일)\\s*|\\s+)';

  const PATTERNS = [
    { order: 'ymd4', re: new RegExp('(?<!\\d)(\\d{4})' + SEP + '(\\d{1,2})' + SEP + '(\\d{1,2})(?!\\d)', 'g') },
    { order: 'ymd2', re: new RegExp('(?<!\\d)(\\d{2})' + SEP + '(\\d{1,2})' + SEP + '(\\d{1,2})(?!\\d)', 'g') },
    { order: 'dmy4', re: new RegExp('(?<!\\d)(\\d{1,2})' + SEP + '(\\d{1,2})' + SEP + '(\\d{4})(?!\\d)', 'g') },
    { order: 'dmy2', re: new RegExp('(?<!\\d)(\\d{1,2})' + SEP + '(\\d{1,2})' + SEP + '(\\d{2})(?!\\d)', 'g') },
    { order: 'ymdplain', re: /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/g },
    { order: 'ymd6', re: /(?<!\d)(\d{2})(\d{2})(\d{2})(?!\d)/g },
    { order: 'ymd4trail', re: new RegExp('(?<!\\d)(\\d{4})' + SEP + '(\\d{1,2})' + SEP + '(\\d{2})\\d{2}(?!\\d)', 'g') }
  ];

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

  function isPlausibleYear(year) {
    const current = new Date().getFullYear();
    return year >= current + MIN_YEAR_OFFSET && year <= current + MAX_YEAR_OFFSET;
  }

  function isPlausibleMonth(month) {
    return month >= 1 && month <= 12;
  }

  function isPlausibleDay(day) {
    return day >= 1 && day <= 31;
  }

  function isoOrNull(year, month, day) {
    if (!isPlausibleYear(year) || !isPlausibleMonth(month) || !isPlausibleDay(day)) return null;
    return toIso(year, month, day);
  }

  function interpretationsFor(parts, order) {
    const a = parts[0];
    const b = parts[1];
    const c = parts[2];
    const options = [];

    if (order === 'ymd4') {
      options.push(isoOrNull(a, b, c));
    } else if (order === 'dmy4') {
      if (isPlausibleYear(c)) {
        options.push(isoOrNull(c, b, a));
      } else if (!isPlausibleYear(a) && isPlausibleMonth(b) && isPlausibleDay(Math.floor(c / 100))) {
        options.push(isoOrNull(expandYear(a), b, Math.floor(c / 100)));
      } else {
        options.push(isoOrNull(c, b, a));
      }
    } else if (order === 'ymdplain') {
      options.push(isoOrNull(a, b, c));
    } else if (order === 'ymd6') {
      options.push(isoOrNull(expandYear(a), b, c));
    } else if (order === 'ymd4trail') {
      options.push(isoOrNull(a, b, c));
    } else {
      options.push(isoOrNull(expandYear(a), b, c));
      options.push(isoOrNull(expandYear(c), a, b));
      options.push(isoOrNull(expandYear(c), b, a));
    }

    return [...new Set(options.filter(Boolean))].slice(0, 1);
  }

  function collectSpans(text) {
    const found = [];

    PATTERNS.forEach(({ re, order }) => {
      re.lastIndex = 0;
      let match = null;
      while ((match = re.exec(text)) !== null) {
        found.push({
          index: match.index,
          end: match.index + match[0].length,
          order,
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

  function isRangeSpan(text) {
    const spans = collectSpans(text);
    if (spans.length < 2) return false;

    for (let index = 1; index < spans.length; index += 1) {
      if (isRangeGap(text, spans[index - 1].end, spans[index].index)) return true;
    }

    return false;
  }

  function pickDate(list, counts, text) {
    if (isRangeSpan(text) && list.length >= 2) {
      return list[list.length - 1];
    }

    let best = list[0];
    list.forEach((date) => {
      const count = counts.get(date.value) || 0;
      const bestCount = counts.get(best.value) || 0;
      if (count > bestCount || (count === bestCount && date.value.localeCompare(best.value) > 0)) {
        best = date;
      }
    });

    return best;
  }

  const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

  function normalizeText(text) {
    return String(text)
      .replace(/\d{1,2}\s*:\s*\d{1,2}/g, ' | ')
      .replace(/(?<!\d)(\d{1,2})\s*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|[D0O]EC)[A-Z]*?\s*([2Z]0[2Z]\d|20\d{2})(?!\d)/gi,
        (all, d, m, y) => y.replace(/z/gi, '2') + '.' + pad2(MONTHS[m.toUpperCase().replace(/^[0O]EC/, 'DEC')]) + '.' + pad2(d))
      .replace(/[A-Za-z]\d(?=\s)/g, ' | ')
      .replace(/(?<!\d)(\d{2})(0[1-9]|1[0-2])[. ](\d{2})(?!\d)/g, '$1.$2.$3');
  }

  function guessYear(text) {
    const match = /(?<![\d.])(0[1-9]|1[0-2])[.\/](\d{2})(?![\d.])/.exec(text);
    if (!match) return null;
    const today = new Date();
    const limit = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30);
    const month = Number(match[1]);
    const day = Number(match[2]);
    let year = today.getFullYear();
    if (new Date(year, month - 1, day) < limit) year += 1;
    return isoOrNull(year, month, day);
  }

  function extractDates(rawText, confidence, counts, options) {
    const text = normalizeText(rawText);
    const spans = collectSpans(text);
    const dates = new Map();
    const counter = counts || new Map();
    const countedHere = new Set();

    spans.forEach((span) => {
      const values = interpretationsFor(span.parts, span.order);

      values.forEach((value) => {
        if (!countedHere.has(value)) {
          counter.set(value, (counter.get(value) || 0) + 1);
          countedHere.add(value);
        }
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

    if (list.length === 0 && options && options.allowMissingYear) {
      const value = guessYear(text);
      if (value) {
        const date = { value, confidence, index: 0, ambiguous: false, yearGuessed: true };
        return { ok: true, text, confidence, dates: [date], chosen: date, uncertain: true, ambiguous: false };
      }
    }
    if (list.length === 0) return { ok: false, reason: 'no-date', text, confidence, dates: [] };
    if (list.length > MAX_CANDIDATES) return { ok: false, reason: 'too-many', text, confidence, dates: list.slice(0, MAX_CANDIDATES) };

    const chosen = pickDate(list, counter, text);
    const uncertain = (counter.get(chosen.value) || 0) <= 1;

    return {
      ok: true,
      text,
      confidence,
      dates: list,
      chosen,
      uncertain,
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

    const width = Math.max(1, Math.round(working.width * scale));
    const height = Math.max(1, Math.round(working.height * scale));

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

  const workerCache = new Map();

  function startWorker(languages) {
    return Tesseract.createWorker(languages, 1, {
      workerPath: new URL('ocr/worker.min.js', BASE).href,
      corePath: OCR_ROOT,
      langPath: new URL('ocr/lang/', BASE).href,
      workerBlobURL: false,
      gzip: false,
      logger: () => {}
    });
  }

  function workerKey(languages) {
    return Array.isArray(languages) ? languages.join('+') : languages;
  }

  function getWorker(languages) {
    const key = workerKey(languages);
    if (!workerCache.has(key)) {
      workerCache.set(key, startWorker(key).catch((error) => {
        workerCache.delete(key);
        throw error;
      }));
    }

    return workerCache.get(key);
  }

  async function disposeWorkers() {
    const pending = [...workerCache.values()];
    workerCache.clear();

    await Promise.all(pending.map(async (workerPromise) => {
      try {
        const worker = await workerPromise;
        if (worker && typeof worker.terminate === 'function') await worker.terminate();
      } catch (error) {
        // 이미 실패한 워커는 정리할 것이 없습니다.
      }
    }));
  }

  function dropWorker(key) {
    const workerPromise = workerCache.get(key);
    workerCache.delete(key);
    if (!workerPromise) return Promise.resolve();

    return workerPromise.then((worker) => {
      if (worker && typeof worker.terminate === 'function') return worker.terminate();
      return null;
    }).catch(() => null);
  }

  async function recognizePass(worker, image, psm) {
    await worker.setParameters({ tessedit_pageseg_mode: String(psm) });
    const data = await worker.recognize(image);
    return data.data || {};
  }

  function fail(reason, text, confidence, passes) {
    return { ok: false, reason, text: text || '', confidence: Number(confidence) || 0, dates: [], passes: passes || [] };
  }

  async function recognize(file) {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      return fail('unreadable');
    }

    const passResults = [];

    let imageReady = false;

    try {
      const prepared = await prepareImage(file);
      const thresholded = await prepareImage(file, { threshold: 160 });
      const rotated = await prepareImage(file, { rotate: -5 });
      const highRes = await prepareImage(file, { maxDimension: 4000, minDimension: 0 });
      imageReady = true;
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
      const counts = new Map();
      const workers = new Map();
      let bestText = '';
      let bestConfidence = -1;
      let chosenText = '';

      const workerFor = async (languages) => {
        const key = workerKey(languages);
        if (!workers.has(key)) workers.set(key, getWorker(languages));
        return workers.get(key);
      };

      const collect = (text, confidence) => {
        const extracted = extractDates(text, confidence, counts);
        if (!extracted.ok) return;
        if (isRangeSpan(text)) chosenText = text;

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

      const runPass = async (pass, languages) => {
        const worker = await workerFor(languages);
        let data;
        try {
          data = await recognizePass(worker, pass.image, pass.psm);
        } catch (error) {
          await dropWorker(workerKey(languages));
          throw error;
        }
        const text = String(data.text || '');
        const confidence = Number(data.confidence || 0);

        passResults.push({
          name: pass.name,
          psm: pass.psm,
          languages: workerKey(languages),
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
      };

      for (const pass of passes) {
        await runPass(pass, 'eng');
      }

      if (candidates.size === 0) {
        for (const pass of korPasses) {
          await runPass(pass, 'kor');
        }
      }

      if (candidates.size > 0) {
        const list = [...candidates.values()].sort((a, b) => a.value.localeCompare(b.value));
        const chosen = pickDate(list, counts, chosenText || bestText);
        return {
          ok: true,
          text: bestText,
          confidence: bestConfidence,
          passes: passResults,
          dates: list,
          chosen,
          uncertain: (counts.get(chosen.value) || 0) <= 1,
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
      if (!imageReady) {
        console.error('FridgeOcr: 이미지를 준비하지 못했습니다.', error);
        return fail('unreadable', '', 0, []);
      }

      await disposeWorkers();
      console.error('FridgeOcr.recognize 실패', error);
      return fail('ocr-error', '', 0, passResults);
    }
  }

  window.FridgeOcr = {
    recognize,
    extractDates,
    cropToFile,
    get _workerPromise() {
      return workerCache.get('eng') || null;
    }
  };
})();
