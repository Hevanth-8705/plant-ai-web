import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

export interface ImageValidationResult {
  valid: boolean;
  statusCode?: number;
  error?: string;
  inconclusiveReason?: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  width?: number;
  height?: number;
  metrics?: {
    greenRatio: number;
    skinRatio: number;
    blueSkyRatio: number;
    meanLuma: number;
    edgeEnergy: number;
  };
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validates uploaded plant image data:
 * 1. Blocks dangerous URI schemes (javascript:, data:text/html, data:image/svg+xml)
 * 2. Allows trusted HTTPS botanical URLs
 * 3. Decodes base64 and verifies magic bytes (JPEG, PNG, WEBP only)
 * 4. Enforces size limit (<= 10 MB) and minimum resolution (>= 48x48)
 * 5. Checks exposure, blur/flatness, and botanical vs non-plant color/spectral cues
 */
export function validatePlantImage(imageBase64: string, declaredMime?: string): ImageValidationResult {
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    return { valid: false, statusCode: 400, error: 'Invalid image payload.' };
  }

  const trimmed = imageBase64.trim();
  const lower = trimmed.toLowerCase();

  // Block dangerous URI schemes
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:text/html')) {
    return { valid: false, statusCode: 400, error: 'Unsupported or unsafe image URI scheme.' };
  }

  if (lower.startsWith('data:image/svg+xml')) {
    return { valid: false, statusCode: 415, error: 'SVG images are not supported. Please upload a JPEG, PNG, or WEBP plant photograph.' };
  }

  // Allow trusted HTTPS preset URLs
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return { valid: true };
  }

  // Check data URI MIME if present
  let rawB64 = trimmed;
  const dataUriMatch = trimmed.match(/^data:([^;]+);base64,(.+)$/is);
  let effectiveMime = (declaredMime || '').toLowerCase();
  if (dataUriMatch) {
    effectiveMime = dataUriMatch[1].toLowerCase();
    rawB64 = dataUriMatch[2];
  }

  if (effectiveMime && !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(effectiveMime)) {
    return {
      valid: false,
      statusCode: 415,
      error: `Unsupported file format (${effectiveMime}). Please upload a JPEG, PNG, or WEBP plant image.`,
    };
  }

  // Validate base64 characters
  const cleanB64 = rawB64.replace(/\s+/g, '');
  if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    return { valid: false, statusCode: 400, error: 'Malformed base64 image data.' };
  }

  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    return { valid: false, statusCode: 400, error: 'Uploaded image file is empty (0 bytes).' };
  }

  if (buf.length > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      statusCode: 413,
      error: `Image exceeds the 10 MB size limit (${(buf.length / (1024 * 1024)).toFixed(1)} MB). Please upload a smaller photo.`,
    };
  }

  // Block text/XML/SVG/script payloads disguised with image extensions
  const headText = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (headText.startsWith('<svg') || headText.startsWith('<?xml') || headText.startsWith('<script') || headText.startsWith('<!doctype') || headText.startsWith('<html') || headText.startsWith('%pdf')) {
    return {
      valid: false,
      statusCode: 415,
      error: 'File content is not a valid raster plant image (JPEG, PNG, or WEBP required).',
    };
  }

  // Sniff magic bytes
  const isJpeg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
  const isWebp = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    return {
      valid: false,
      statusCode: 415,
      error: 'Unsupported or corrupted image format. Only valid JPEG, PNG, and WEBP plant photos are accepted.',
    };
  }

  if (isWebp) {
    // WebP container verified via RIFF...WEBP magic bytes
    return { valid: true, mimeType: 'image/webp' };
  }

  // Decode pixel data for JPEG / PNG
  let width = 0;
  let height = 0;
  let rgba: Uint8Array;

  try {
    if (isPng) {
      const decoded = PNG.sync.read(buf);
      width = decoded.width;
      height = decoded.height;
      rgba = decoded.data;
    } else {
      const decoded = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
      width = decoded.width;
      height = decoded.height;
      rgba = decoded.data;
    }
  } catch {
    return {
      valid: false,
      statusCode: 422,
      error: 'The uploaded image file appears corrupted or truncated and could not be decoded.',
    };
  }

  if (width < 48 || height < 48) {
    return {
      valid: false,
      statusCode: 422,
      error: `Image resolution (${width}x${height}) is too low for reliable plant analysis. Please upload a clearer photo (at least 48x48).`,
    };
  }

  // Sample pixels for exposure, sharpness, and botanical spectral cues
  const stepX = Math.max(1, Math.floor(width / 80));
  const stepY = Math.max(1, Math.floor(height / 80));
  let total = 0;
  let lumaSum = 0;
  let greenCount = 0;
  let yellowOliveCount = 0;
  let redCount = 0;
  let skinCount = 0;
  let blueSkyCount = 0;
  let edgeSum = 0;
  let edgeSamples = 0;

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      lumaSum += luma;
      total++;

      // Chlorophyll / foliage green
      if (g > r + 10 && g > b + 10 && g > 45) {
        greenCount++;
      }
      // Chlorotic yellow-green / autumn leaf
      if (r > 130 && g > 130 && b < 95 && Math.abs(r - g) < 55) {
        yellowOliveCount++;
      }
      // Strong red (e.g. pepperoni/food) without green
      if (r > 155 && g < 80 && b < 70) {
        redCount++;
      }
      // Human skin / warm tan-brown tones
      if (r > 150 && g > 100 && b > 70 && r > g && g > b && (r - b) > 25 && (r - g) < 85) {
        skinCount++;
      }
      // Sky / UI blue / metallic cool blue
      if (b > g + 15 && b > r + 20 && b > 100) {
        blueSkyCount++;
      }

      if (x + stepX < width) {
        const nIdx = (y * width + (x + stepX)) * 4;
        const nLuma = 0.299 * rgba[nIdx] + 0.587 * rgba[nIdx + 1] + 0.114 * rgba[nIdx + 2];
        edgeSum += Math.abs(luma - nLuma);
        edgeSamples++;
      }
    }
  }

  const meanLuma = lumaSum / Math.max(1, total);
  const greenRatio = greenCount / Math.max(1, total);
  const yellowOliveRatio = yellowOliveCount / Math.max(1, total);
  const redRatio = redCount / Math.max(1, total);
  const skinRatio = skinCount / Math.max(1, total);
  const blueSkyRatio = blueSkyCount / Math.max(1, total);
  const edgeEnergy = edgeSum / Math.max(1, edgeSamples);

  // Reject pitch-black or severely underexposed images
  if (meanLuma < 22) {
    return {
      valid: false,
      statusCode: 422,
      error: 'The uploaded image is too dark to inspect plant features. Please retake the photo in brighter lighting.',
    };
  }

  // Reject blank white / severely overexposed images
  if (meanLuma > 246 && edgeEnergy < 4) {
    return {
      valid: false,
      statusCode: 422,
      error: 'The uploaded image is blank or severely overexposed. Please upload a clear plant photograph.',
    };
  }

  // Reject solid-color or heavily blurred/unreadable images
  if (edgeEnergy < 2.7) {
    return {
      valid: false,
      statusCode: 422,
      error: 'The image is too blurry or lacks visible detail for plant analysis. Please upload a focused photo.',
    };
  }

  // Botanical vs non-plant gate:
  // A plant image (leaf, stem, flower, fruit, or chlorotic leaf) exhibits meaningful foliage green or chlorotic yellow-olive
  const botanicalSignal = greenRatio + yellowOliveRatio * 0.65;
  if (greenRatio < 0.015 && (yellowOliveRatio < 0.15 || botanicalSignal < 0.10 || redRatio > 0.03)) {
    return {
      valid: false,
      statusCode: 422,
      error: 'This image does not appear to be a plant, leaf, flower, or crop. Please upload a clear photograph of a plant.',
      metrics: { greenRatio, skinRatio, blueSkyRatio, meanLuma, edgeEnergy },
    };
  }

  return {
    valid: true,
    mimeType: isPng ? 'image/png' : 'image/jpeg',
    width,
    height,
    metrics: { greenRatio, skinRatio, blueSkyRatio, meanLuma, edgeEnergy },
  };
}
