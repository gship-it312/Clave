import type { OmrBoundingBox, OmrGrayImage, OmrPreprocessingReport } from './types';

export function makeBbox(
  x: number,
  y: number,
  width: number,
  height: number,
  imageWidth: number,
  imageHeight: number
): OmrBoundingBox {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const cx = Math.max(0, Math.min(safeW, x));
  const cy = Math.max(0, Math.min(safeH, y));
  const cw = Math.max(1, Math.min(safeW - cx, width));
  const ch = Math.max(1, Math.min(safeH - cy, height));
  return {
    x: cx,
    y: cy,
    width: cw,
    height: ch,
    normX: cx / safeW,
    normY: cy / safeH,
    normWidth: cw / safeW,
    normHeight: ch / safeH,
  };
}

export function rgbaToGrayscale(rgba: Uint8ClampedArray, width: number, height: number): OmrGrayImage {
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const a = rgba[i * 4 + 3] / 255;
    // Composite over white background
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    data[i] = Math.round(lum * a + 255 * (1 - a));
  }
  return { width, height, data };
}

export function computeContrastScore(img: OmrGrayImage): number {
  if (img.data.length === 0) return 0;
  let min = 255;
  let max = 0;
  for (let i = 0; i < img.data.length; i++) {
    const v = img.data[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return (max - min) / 255;
}

export function normalizeContrast(img: OmrGrayImage): { image: OmrGrayImage; stretched: boolean } {
  const hist = new Int32Array(256);
  for (let i = 0; i < img.data.length; i++) hist[img.data[i]] += 1;

  const total = img.data.length;
  const lowTarget = Math.floor(total * 0.01);
  const highTarget = Math.floor(total * 0.99);
  let acc = 0;
  let low = 0;
  let high = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      low = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      high = v;
      break;
    }
  }

  const range = high - low;
  if (range <= 1 || (low <= 5 && high >= 250)) {
    return { image: { width: img.width, height: img.height, data: img.data.slice() }, stretched: false };
  }

  const out = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < img.data.length; i++) {
    const norm = ((img.data[i] - low) / range) * 255;
    out[i] = Math.max(0, Math.min(255, Math.round(norm)));
  }
  return { image: { width: img.width, height: img.height, data: out }, stretched: true };
}

export function computeOtsuThreshold(img: OmrGrayImage): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < img.data.length; i++) hist[img.data[i]] += 1;
  const total = img.data.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestMid = 160;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      bestMid = Math.round((mB + mF) / 2);
    }
  }
  return bestMid;
}

export function denoiseIsolatedPixels(img: OmrGrayImage, threshold: number): { image: OmrGrayImage; removed: number } {
  const { width, height, data } = img;
  const out = data.slice();
  let removed = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (data[idx] >= threshold) continue;
      let darkNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (data[(y + dy) * width + (x + dx)] < threshold) darkNeighbors += 1;
        }
      }
      if (darkNeighbors === 0) {
        out[idx] = 255;
        removed += 1;
      }
    }
  }
  return { image: { width, height, data: out }, removed };
}

export function estimateSkewAngleDeg(img: OmrGrayImage, threshold: number): number {
  const { width, height, data } = img;
  const stepX = Math.max(1, Math.floor(width / 160));
  const stepY = Math.max(1, Math.floor(height / 160));
  let bestAngle = 0;
  let bestScore = -1;

  for (let angle = -4; angle <= 4; angle += 0.5) {
    const rad = (angle * Math.PI) / 180;
    const tanA = Math.tan(rad);
    const proj = new Float64Array(height);
    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        if (data[y * width + x] < threshold) {
          const yShift = Math.round(y - (x - width / 2) * tanA);
          if (yShift >= 0 && yShift < height) {
            proj[yShift] += 1;
          }
        }
      }
    }
    let score = 0;
    for (let y = 0; y < height; y++) {
      score += proj[y] * proj[y];
    }
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
    }
  }
  return Math.abs(bestAngle) < 0.5 ? 0 : bestAngle;
}

export function deskewImage(img: OmrGrayImage, angleDeg: number): OmrGrayImage {
  if (Math.abs(angleDeg) < 0.1) return img;
  const { width, height, data } = img;
  const out = new Uint8ClampedArray(width * height).fill(255);
  const rad = (-angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = width / 2;
  const cy = height / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const sx = Math.round(dx * cos - dy * sin + cx);
      const sy = Math.round(dx * sin + dy * cos + cy);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        out[y * width + x] = data[sy * width + sx];
      }
    }
  }
  return { width, height, data: out };
}

export function detectPageBounds(img: OmrGrayImage, threshold: number): OmrBoundingBox {
  const { width, height, data } = img;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[y * width + x] < threshold) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!found) {
    return makeBbox(0, 0, width, height, width, height);
  }
  return makeBbox(minX, minY, maxX - minX + 1, maxY - minY + 1, width, height);
}

export function preprocessOmrImage(raw: OmrGrayImage): {
  image: OmrGrayImage;
  report: OmrPreprocessingReport;
} {
  const contrasted = normalizeContrast(raw);
  const threshold = computeOtsuThreshold(contrasted.image);
  const denoised = denoiseIsolatedPixels(contrasted.image, threshold);
  const skewAngleDeg = estimateSkewAngleDeg(denoised.image, threshold);
  const deskewed = skewAngleDeg !== 0 ? deskewImage(denoised.image, skewAngleDeg) : denoised.image;
  const pageBounds = detectPageBounds(deskewed, threshold);

  return {
    image: deskewed,
    report: {
      originalWidth: raw.width,
      originalHeight: raw.height,
      skewAngleDeg,
      contrastStretchApplied: contrasted.stretched,
      denoisedPixels: denoised.removed,
      pageBounds,
      binaryThreshold: threshold,
    },
  };
}
