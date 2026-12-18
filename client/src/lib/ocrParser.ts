export interface ExtractedCard {
  full_name: string;
  phone: string;
  email: string;
  business_name: string;
  designation: string;
  business_website: string;
}

/**
 * Upscale, convert to grayscale, and boost contrast/sharpness on an offscreen canvas
 * so Tesseract reads small or low-light visiting card text with high accuracy.
 */
async function preprocessCardImage(file: File): Promise<Blob | File> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const targetMinWidth = 1600;
        const scale = img.width < targetMinWidth ? Math.min(3, targetMinWidth / img.width) : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        // Compute average luminance for adaptive contrast stretch
        let totalLum = 0;
        const count = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          totalLum += lum;
        }
        const avgLum = totalLum / count;
        const contrast = 1.45;
        const intercept = 128 * (1 - contrast) + (avgLum < 110 ? 22 : 0);

        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          let v = lum * contrast + intercept;
          v = Math.max(0, Math.min(255, v));
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        }

        ctx.putImageData(imgData, 0, 0);
        canvas.toBlob(
          (blob) => resolve(blob || file),
          'image/png',
          1.0
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

const COMPANY_KEYWORDS =
  /\b(pvt|ltd|llp|inc|corp|solutions|technologies|tech|systems|enterprises|textiles|industries|services|agency|studio|group|traders|associates|consultancy|consulting|ventures|exports|imports|india|global|digital|media|works|labs|soft)\b/i;

const DESIGNATION_KEYWORDS =
  /\b(ceo|cto|cfo|coo|founder|co-founder|director|manager|head|lead|executive|officer|president|vp|partner|proprietor|owner|engineer|developer|designer|consultant|architect|sales|marketing|specialist|coordinator)\b/i;

const ADDRESS_KEYWORDS =
  /\b(road|rd|street|st|lane|nagar|layout|sector|phase|floor|block|building|tower|plaza|complex|city|pin|pincode|india|tamilnadu|karnataka|maharashtra|delhi|mumbai|chennai|bangalore|coimbatore|hyderabad)\b/i;

export function extractBusinessCardFields(rawText: string): ExtractedCard {
  const cleanLines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[|~`^_=]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 2 && /[a-zA-Z0-9]/.test(l));

  const fullText = cleanLines.join('\n');

  // Email
  const emailMatch = fullText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const email = emailMatch?.[0] || '';

  // Website
  const webMatch = fullText.match(/(?:https?:\/\/|www\.)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[^\s]*/i);
  const business_website = webMatch?.[0] || '';

  // Phone: collect all candidates, prefer 10+ digit mobile numbers
  const phoneMatches = fullText.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}/g) || [];
  const validPhones = phoneMatches
    .map((p) => p.trim())
    .filter((p) => {
      const digits = p.replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 15;
    });
  const preferredPhone =
    validPhones.find((p) => p.replace(/\D/g, '').length >= 10) || validPhones[0] || '';

  // Filter out lines that are purely contact/address lines for Name / Company / Designation detection
  const textLines = cleanLines.filter((line) => {
    if (email && line.includes(email)) return false;
    if (business_website && line.includes(business_website)) return false;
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
  const processed = await preprocessCardImage(file);
  const { createWorker, PSM } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    });
    const { data } = await worker.recognize(processed);
    return extractBusinessCardFields(data.text || '');
  } finally {
    await worker.terminate();
  }
}
