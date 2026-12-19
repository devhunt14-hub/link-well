export interface ExtractedCard {
  full_name: string;
  phone: string;
  email: string;
  business_name: string;
  designation: string;
  business_website: string;
}

/**
 * Load an image File into an HTMLImageElement cleanly.
 */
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
 * Computer-vision preprocessing pipeline for business cards & photo-to-text:
 * 1. High-quality upscaling to >= 1800px width (capped at 2400px for mobile speed).
 * 2. Luminance grayscale conversion + automatic dark-card inversion detection.
 * 3. 3x3 Unsharp-mask edge sharpening to crisp up small/blurry text strokes.
 * 4. Integral-image Sauvola adaptive thresholding (handles uneven lighting, shadows & glare).
 * Returns both a sharpened grayscale blob and a Sauvola-binarized blob for dual-pass OCR.
 */
async function preprocessCardImageCv(file: File): Promise<{ binarized: Blob | File; sharpened: Blob | File }> {
  try {
    const img = await loadImageFromFile(file);
    const targetMinWidth = 1800;
    const maxWidth = 2400;
    const rawScale = img.width < targetMinWidth ? Math.min(3, targetMinWidth / Math.max(1, img.width)) : 1;
    const w = Math.min(maxWidth, Math.round(img.width * rawScale));
    const h = Math.round(img.height * (w / Math.max(1, img.width)));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { binarized: file, sharpened: file };

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const n = w * h;

    // Step 1: Grayscale luminance + dark-card detection
    const gray = new Uint8ClampedArray(n);
    let darkPixels = 0;
    let minLum = 255;
    let maxLum = 0;
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      const lum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      gray[i] = lum;
      if (lum < 105) darkPixels++;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }

    // Invert if card has a dark background with light text
    const isDarkCard = darkPixels / n > 0.6;
    const lumRange = Math.max(1, maxLum - minLum);
    const normalized = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i++) {
      const stretched = ((gray[i] - minLum) * 255) / lumRange;
      normalized[i] = isDarkCard ? 255 - stretched : stretched;
    }

    // Step 2: 3x3 Unsharp-mask sharpening
    const sharp = new Uint8ClampedArray(n);
    const sharpStrength = 0.75;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          sharp[idx] = normalized[idx];
          continue;
        }
        const blur =
          (normalized[idx - w - 1] +
            normalized[idx - w] +
            normalized[idx - w + 1] +
            normalized[idx - 1] +
            normalized[idx] +
            normalized[idx + 1] +
            normalized[idx + w - 1] +
            normalized[idx + w] +
            normalized[idx + w + 1]) /
          9;
        const val = normalized[idx] + sharpStrength * (normalized[idx] - blur);
        sharp[idx] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      }
    }

    // Write sharpened grayscale image first
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      const v = sharp[i];
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    const sharpenedBlob = await new Promise<Blob | File>((res) =>
      canvas.toBlob((b) => res(b || file), 'image/png', 1.0)
    );

    // Step 3: Integral-image Sauvola adaptive thresholding
    const stride = w + 1;
    const integral = new Float64Array(stride * (h + 1));
    const integralSq = new Float64Array(stride * (h + 1));
    for (let y = 1; y <= h; y++) {
      let rowSum = 0;
      let rowSqSum = 0;
      const rowOffset = (y - 1) * w;
      const curRow = y * stride;
      const prevRow = (y - 1) * stride;
      for (let x = 1; x <= w; x++) {
        const val = sharp[rowOffset + (x - 1)];
        rowSum += val;
        rowSqSum += val * val;
        integral[curRow + x] = integral[prevRow + x] + rowSum;
        integralSq[curRow + x] = integralSq[prevRow + x] + rowSqSum;
      }
    }

    const halfWin = Math.max(12, Math.min(24, Math.round(w / 70)));
    const k = 0.2;
    const R = 128;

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

        const sumSq =
          integralSq[(y2 + 1) * stride + (x2 + 1)] -
          integralSq[y1 * stride + (x2 + 1)] -
          integralSq[(y2 + 1) * stride + x1] +
          integralSq[y1 * stride + x1];

        const mean = sum / area;
        const variance = Math.max(0, sumSq / area - mean * mean);
        const std = Math.sqrt(variance);
        const threshold = mean * (1 + k * (std / R - 1));

        const idx = y * w + x;
        const bin = sharp[idx] > threshold ? 255 : 0;
        const p = idx * 4;
        data[p] = bin;
        data[p + 1] = bin;
        data[p + 2] = bin;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const binarizedBlob = await new Promise<Blob | File>((res) =>
      canvas.toBlob((b) => res(b || file), 'image/png', 1.0)
    );

    return { binarized: binarizedBlob, sharpened: sharpenedBlob };
  } catch {
    return { binarized: file, sharpened: file };
  }
}

const COMPANY_KEYWORDS =
  /\b(pvt|ltd|llp|inc|corp|solutions|technologies|tech|systems|enterprises|textiles|industries|services|agency|studio|group|traders|associates|consultancy|consulting|ventures|exports|imports|india|global|digital|media|works|labs|soft|clinic|hospital|builders|developers|motors)\b/i;

const DESIGNATION_KEYWORDS =
  /\b(ceo|cto|cfo|coo|founder|co-founder|director|manager|head|lead|executive|officer|president|vp|partner|proprietor|owner|engineer|developer|designer|consultant|architect|sales|marketing|specialist|coordinator|advocate|doctor|dr)\b/i;

const ADDRESS_KEYWORDS =
  /\b(road|rd|street|st|lane|nagar|layout|sector|phase|floor|block|building|tower|plaza|complex|city|pin|pincode|india|tamilnadu|karnataka|maharashtra|delhi|mumbai|chennai|bangalore|bengaluru|coimbatore|hyderabad|pune|kolkata)\b/i;

function normalizePhoneCandidates(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const candidates: string[] = [];
  for (const rawLine of lines) {
    // Fix common OCR digit confusions in phone-like tokens (e.g. +91 98O45 l2345)
    const line = rawLine.replace(/(?<=\d)[Oo](?=\d)/g, '0').replace(/(?<=\d)[Il](?=\d)/g, '1');
    const matches = line.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}/g) || [];
    for (const m of matches) {
      const cleaned = m.trim().replace(/\s+/g, ' ');
      const digits = cleaned.replace(/\D/g, '');
      if (digits.length >= 8 && digits.length <= 15) {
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
        .replace(/^(?:name|mob|mobile|tel|phone|ph|cell|email|e-mail|mail|web|website|company)\s*[:\-]\s*/i, '')
        .replace(/[|~`^_=]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length >= 2 && /[a-zA-Z0-9]/.test(l));

  const fullText = cleanLines.join('\n');

  // Email (fix spaces around @ if OCR split it)
  const normalizedForEmail = fullText.replace(/\s*@\s*/g, '@').replace(/\s*\.\s*(com|in|org|net|co\.in|io|ai)\b/gi, '.$1');
  const emailMatch = normalizedForEmail.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const email = emailMatch?.[0]?.toLowerCase() || '';

  // Website
  const webMatch = fullText.match(/(?:https?:\/\/|www\.)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s]*/i);
  const business_website = webMatch?.[0]?.toLowerCase() || '';

  // Phone: prefer 10+ digit mobile numbers
  const validPhones = normalizePhoneCandidates(fullText);
  const preferredPhone =
    validPhones.find((p) => p.replace(/\D/g, '').length >= 10) || validPhones[0] || '';

  const textLines = cleanLines.filter((line) => {
    if (email && line.toLowerCase().includes(email)) return false;
    if (business_website && line.toLowerCase().includes(business_website)) return false;
    const digitCount = (line.match(/\d/g) || []).length;
    if (digitCount >= 6) return false;
    if (ADDRESS_KEYWORDS.test(line) && line.length > 22) return false;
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
    if (!designation && DESIGNATION_KEYWORDS.test(line)) {
      designation = line;
      continue;
    }
  }

  for (const line of textLines) {
    if (line === business_name || line === designation) continue;
    const words = line.split(' ').filter((w) => /^[a-zA-Z.]+$/.test(w));
    if (words.length >= 1 && words.length <= 4 && line.length >= 3 && line.length <= 40) {
      full_name = line;
      break;
    }
  }

  if (!business_name) {
    const remaining = textLines.find((l) => l !== full_name && l !== designation);
    if (remaining) business_name = remaining;
    else if (email && !/@(gmail|yahoo|outlook|hotmail|icloud)\./i.test(email)) {
      const domain = email.split('@')[1]?.split('.')[0];
      if (domain) business_name = domain.charAt(0).toUpperCase() + domain.slice(1);
    }
  }

  return {
    full_name,
    phone: preferredPhone,
    email,
    business_name,
    designation,
    business_website,
  };
}

export async function runHighAccuracyOcr(file: File): Promise<ExtractedCard> {
  const { binarized, sharpened } = await preprocessCardImageCv(file);
  const { createWorker, PSM } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    });

    const pass1 = await worker.recognize(binarized);
    const primary = extractBusinessCardFields(pass1.data.text || '');

    // If any key field is missing or OCR confidence is low, run a second pass on the sharpened grayscale image
    const missingKeyField = !primary.full_name || !primary.phone || !primary.email || !primary.business_name;
    if (missingKeyField || (pass1.data.confidence ?? 100) < 72) {
      const pass2 = await worker.recognize(sharpened);
      const secondary = extractBusinessCardFields(pass2.data.text || '');
      return {
        full_name: primary.full_name || secondary.full_name,
        phone: primary.phone || secondary.phone,
        email: primary.email || secondary.email,
        business_name: primary.business_name || secondary.business_name,
        designation: primary.designation || secondary.designation,
        business_website: primary.business_website || secondary.business_website,
      };
    }

    return primary;
  } finally {
    await worker.terminate();
  }
}
