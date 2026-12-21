export interface ExtractedCard {
  full_name: string;
  phone: string;
  email: string;
  business_name: string;
  designation: string;
  business_website: string;
}

// Persistent singleton Tesseract worker — eliminates 5-10s init cost on every scan
let workerPromise: Promise<any> | null = null;

async function getOcrWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, PSM } = await import('tesseract.js');
      const worker = await createWorker('eng');
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: '1',
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/** Pre-warm the Tesseract WASM worker as soon as the scanner modal opens. */
export function warmUpOcrWorker(): void {
  void getOcrWorker().catch(() => {});
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    img.src = url;
  });
}

/**
 * Fast & accurate preprocessing pipeline for business cards:
 * - Scales image into the sweet-spot width (1100-1500px) for speed & crisp glyph height.
 * - Luminance grayscale + percentile contrast stretch (robust against glare & dark corners).
 * - Auto-inverts dark cards with light text.
 * - Mild 3x3 unsharp mask to crisp up small text strokes.
 * Returns a fast enhanced canvas/blob plus an optional Sauvola-binarized blob for fallback.
 */
async function preprocessCardFast(
  file: File,
  includeBinarized: boolean
): Promise<{ enhanced: Blob | File; binarized?: Blob | File }> {
  try {
    const img = await loadImageFromFile(file);
    const minTarget = 1100;
    const maxTarget = 1500;
    const scale =
      img.width < minTarget
        ? Math.min(2.5, minTarget / Math.max(1, img.width))
        : img.width > maxTarget
        ? maxTarget / img.width
        : 1;
    const w = Math.max(320, Math.round(img.width * scale));
    const h = Math.max(200, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { enhanced: file };

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const n = w * h;

    // Step 1: Grayscale + histogram for percentile stretch
    const gray = new Uint8ClampedArray(n);
    const hist = new Uint32Array(256);
    let darkPixels = 0;
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      const lum = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      gray[i] = lum;
      hist[lum]++;
      if (lum < 105) darkPixels++;
    }

    // 2nd and 98th percentiles ignore extreme glare/shadow pixels
    const lowCut = Math.floor(n * 0.02);
    const highCut = Math.floor(n * 0.98);
    let acc = 0;
    let pLow = 0;
    let pHigh = 255;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= lowCut) {
        pLow = i;
        break;
      }
    }
    acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= highCut) {
        pHigh = i;
        break;
      }
    }

    const isDarkCard = darkPixels / n > 0.62;
    const range = Math.max(1, pHigh - pLow);
    const normalized = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i++) {
      const raw = ((gray[i] - pLow) * 255) / range;
      const clamped = raw < 0 ? 0 : raw > 255 ? 255 : raw;
      normalized[i] = isDarkCard ? 255 - clamped : clamped;
    }

    // Step 2: Fast mild unsharp mask
    const sharp = new Uint8ClampedArray(n);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const isBorderY = y === 0 || y === h - 1;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        if (isBorderY || x === 0 || x === w - 1) {
          sharp[idx] = normalized[idx];
          continue;
        }
        const c = normalized[idx];
        const blur =
          (normalized[idx - w] + normalized[idx + w] + normalized[idx - 1] + normalized[idx + 1]) >> 2;
        const val = c + ((c - blur) * 3) / 5;
        sharp[idx] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      }
    }

    for (let i = 0; i < n; i++) {
      const p = i * 4;
      const v = sharp[i];
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const enhanced = await new Promise<Blob | File>((res) =>
      canvas.toBlob((b) => res(b || file), 'image/jpeg', 0.92)
    );

    if (!includeBinarized) {
      return { enhanced };
    }

    // Optional adaptive threshold fallback for low-contrast / shadowed cards
    const stride = w + 1;
    const integral = new Float64Array(stride * (h + 1));
    for (let y = 1; y <= h; y++) {
      let rowSum = 0;
      const rowOffset = (y - 1) * w;
      const curRow = y * stride;
      const prevRow = (y - 1) * stride;
      for (let x = 1; x <= w; x++) {
        rowSum += sharp[rowOffset + (x - 1)];
        integral[curRow + x] = integral[prevRow + x] + rowSum;
      }
    }

    const halfWin = Math.max(10, Math.min(20, Math.round(w / 70)));
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - halfWin);
      const y2 = Math.min(h - 1, y + halfWin);
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - halfWin);
        const x2 = Math.min(w - 1, x + halfWin);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[(y2 + 1) * stride + (x2 + 1)] -
          integral[y1 * stride + (x2 + 1)] -
          integral[(y2 + 1) * stride + x1] +
          integral[y1 * stride + x1];
        const mean = sum / area;
        const idx = y * w + x;
        const bin = sharp[idx] > mean * 0.88 ? 255 : 0;
        const p = idx * 4;
        data[p] = bin;
        data[p + 1] = bin;
        data[p + 2] = bin;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const binarized = await new Promise<Blob | File>((res) =>
      canvas.toBlob((b) => res(b || file), 'image/png', 1.0)
    );

    return { enhanced, binarized };
  } catch {
    return { enhanced: file };
  }
}

const COMPANY_KEYWORDS =
  /\b(pvt|ltd|llp|inc|corp|solutions|technologies|tech|systems|enterprises|textiles|industries|services|agency|studio|group|traders|associates|consultancy|consulting|ventures|exports|imports|global|digital|media|works|labs|soft|clinic|hospital|builders|developers|motors|foods|designs|communications|network|marketing|logistics|pharma|jewellers|apparels)\b/i;

const DESIGNATION_KEYWORDS =
  /\b(ceo|cto|cfo|coo|founder|co-founder|managing\s+director|director|general\s+manager|manager|head|lead|executive|officer|president|vice\s+president|vp|partner|proprietor|owner|engineer|developer|designer|consultant|architect|sales|marketing|specialist|coordinator|advocate|doctor|dr\.?)\b/i;

const ADDRESS_KEYWORDS =
  /\b(road|rd\.?|street|st\.?|lane|nagar|layout|sector|phase|floor|block|building|tower|plaza|complex|pin\s*code|pincode|india|tamil\s*nadu|karnataka|maharashtra|delhi|mumbai|chennai|bangalore|bengaluru|coimbatore|hyderabad|pune|kolkata|kerala|kochi|madurai|salem|erode|tiruppur|gst|gstin|cin|pan)\b/i;

function normalizePhoneCandidates(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const candidates: string[] = [];
  for (const rawLine of lines) {
    // Fix common OCR digit confusions inside numbers
    const line = rawLine
      .replace(/(?<=\d|\+)[Oo](?=\d)/g, '0')
      .replace(/(?<=\d)[Oo](?=\d|\b)/g, '0')
      .replace(/(?<=\d)[Il|](?=\d)/g, '1')
      .replace(/(?<=\d)[Ss](?=\d)/g, '5')
      .replace(/\s*-\s*/g, '-');
    const matches = line.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){2,4}\d{2,5}/g) || [];
    for (const m of matches) {
      const cleaned = m.trim().replace(/\s+/g, ' ');
      const digits = cleaned.replace(/\D/g, '');
      // Ignore PIN codes / years / GST fragments
      if (digits.length >= 10 && digits.length <= 13) {
        candidates.push(cleaned);
      } else if (digits.length >= 8 && digits.length <= 15 && /^\+/.test(cleaned)) {
        candidates.push(cleaned);
      }
    }
  }
  return candidates;
}

export function extractBusinessCardFields(rawText: string): ExtractedCard {
  const cleanLines = rawText
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^(?:name|mob(?:ile)?|tel(?:ephone)?|phone|ph|cell|call|whatsapp|wa|email|e-mail|mail|web(?:site)?|company|org)\s*[:\-|.]\s*/i, '')
        .replace(/[|~`^_=•·]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length >= 2 && /[a-zA-Z0-9]/.test(l));

  const fullText = cleanLines.join('\n');

  // Email: handle OCR spaces around @ and dots
  const emailNorm = fullText
    .replace(/\s*@\s*/g, '@')
    .replace(/\s*\.\s*(com|in|org|net|co\.in|io|ai|biz|info|co)\b/gi, '.$1');
  const emailMatch = emailNorm.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const email = emailMatch?.[0]?.toLowerCase() || '';

  // Website
  const webMatch = fullText.match(/(?:https?:\/\/|www\.)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s,;]*/i);
  const business_website = webMatch?.[0]?.toLowerCase().replace(/[.)]+$/, '') || '';

  // Phone: prefer +country or 10-digit mobile numbers starting with 6-9 (India) or any 10+ digit
  const phones = normalizePhoneCandidates(fullText);
  const phone =
    phones.find((p) => {
      const d = p.replace(/\D/g, '');
      return d.length === 12 && d.startsWith('91') && /^[6-9]/.test(d.slice(2));
    }) ||
    phones.find((p) => {
      const d = p.replace(/\D/g, '');
      return d.length === 10 && /^[6-9]/.test(d);
    }) ||
    phones[0] ||
    '';

  const textLines = cleanLines.filter((line) => {
    const low = line.toLowerCase();
    if (email && low.includes(email)) return false;
    if (business_website && low.includes(business_website)) return false;
    if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(line)) return false;
    const digitCount = (line.match(/\d/g) || []).length;
    if (digitCount >= 6) return false;
    if (ADDRESS_KEYWORDS.test(line) && (line.length > 20 || line.includes(','))) return false;
    return true;
  });

  let business_name = '';
  let designation = '';
  let full_name = '';

  for (const line of textLines) {
    if (!business_name && COMPANY_KEYWORDS.test(line)) {
      business_name = line;
      continue;
    }
    if (!designation && DESIGNATION_KEYWORDS.test(line) && line.length <= 48) {
      designation = line;
      continue;
    }
  }

  // Pick best candidate for person's full name (1-4 alpha words, title/proper case preferred)
  for (const line of textLines) {
    if (line === business_name || line === designation) continue;
    const clean = line.replace(/^(?:mr|mrs|ms|dr|er|prof)\.?\s+/i, '');
    const words = clean.split(' ').filter((w) => /^[a-zA-Z.]+$/.test(w) && w.length >= 1);
    if (words.length >= 1 && words.length <= 4 && clean.length >= 3 && clean.length <= 36 && !/[&/\\]/.test(line)) {
      full_name = line;
      break;
    }
  }

  if (!business_name) {
    const remaining = textLines.find((l) => l !== full_name && l !== designation && l.length >= 3);
    if (remaining) {
      business_name = remaining;
    } else if (email && !/@(gmail|yahoo|outlook|hotmail|icloud|live|rediffmail)\./i.test(email)) {
      const domain = email.split('@')[1]?.split('.')[0];
      if (domain && domain.length >= 2) {
        business_name = domain.charAt(0).toUpperCase() + domain.slice(1);
      }
    }
  }

  return {
    full_name,
    phone,
    email,
    business_name,
    designation,
    business_website,
  };
}

/**
 * Fast, persistent-worker OCR.
 * Pass 1 uses the fast contrast-stretched image. Pass 2 (adaptive Sauvola binarization)
 * runs ONLY if key fields are missing or confidence is low.
 */
export async function runHighAccuracyOcr(file: File): Promise<ExtractedCard> {
  const { enhanced } = await preprocessCardFast(file, false);
  const worker = await getOcrWorker();

  const pass1 = await worker.recognize(enhanced);
  const primary = extractBusinessCardFields(pass1?.data?.text || '');
  const conf = Number(pass1?.data?.confidence ?? 0);

  const hasPhone = Boolean(primary.phone && primary.phone.replace(/\D/g, '').length >= 10);
  const hasEmail = Boolean(primary.email);
  const hasName = Boolean(primary.full_name);

  if ((hasPhone && hasName) || (hasEmail && hasName) || conf >= 78) {
    return primary;
  }

  // Fallback pass with adaptive binarization only when needed
  const { binarized } = await preprocessCardFast(file, true);
  if (!binarized) return primary;

  const pass2 = await worker.recognize(binarized);
  const secondary = extractBusinessCardFields(pass2?.data?.text || '');

  return {
    full_name: primary.full_name || secondary.full_name,
    phone: primary.phone || secondary.phone,
    email: primary.email || secondary.email,
    business_name: primary.business_name || secondary.business_name,
    designation: primary.designation || secondary.designation,
    business_website: primary.business_website || secondary.business_website,
  };
}
