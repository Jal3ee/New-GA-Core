/**
 * Pure-JS 4-corner Perspective Warp (3x3 Homography) + Thermal Receipt Enhancement
 * Designed for driver-photographed fuel receipts with tilt, curvature, and shadows.
 */

function solveLinearSystem8(A, b) {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let maxRow = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) {
        maxRow = r;
      }
    }
    if (Math.abs(M[maxRow][col]) < 1e-10) {
      return null;
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];

    const pivot = M[col][col];
    for (let j = col; j <= n; j += 1) {
      M[col][j] /= pivot;
    }
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j += 1) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Computes 3x3 homography matrix mapping (x, y) in dst -> (u, v) in src.
 * dstCorners and srcCorners are 4-element arrays: [TL, TR, BR, BL]
 */
export function computeHomography(dstCorners, srcCorners) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = dstCorners[i];
    const [u, v] = srcCorners[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem8(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Auto-detects bright thermal receipt paper corners in normalized [0..1] coordinates:
 * returns [TL, TR, BR, BL] as [{x, y}, ...]
 */
export function detectReceiptCornersFromCanvas(canvas) {
  const defaultCorners = [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 }
  ];
  try {
    const maxW = 240;
    const scale = Math.min(1, maxW / Math.max(1, canvas.width));
    const w = Math.max(32, Math.round(canvas.width * scale));
    const h = Math.max(32, Math.round(canvas.height * scale));

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (!tctx) return defaultCorners;
    tctx.drawImage(canvas, 0, 0, w, h);
    const imgData = tctx.getImageData(0, 0, w, h).data;

    let sum = 0;
    const luma = new Float32Array(w * h);
    for (let i = 0; i < w * h; i += 1) {
      const y = 0.299 * imgData[i * 4] + 0.587 * imgData[i * 4 + 1] + 0.114 * imgData[i * 4 + 2];
      luma[i] = y;
      sum += y;
    }
    const mean = sum / (w * h);
    const thresh = Math.min(215, Math.max(125, mean + 22));

    let tl = null;
    let tr = null;
    let br = null;
    let bl = null;
    let minSum = Infinity;
    let maxSum = -Infinity;
    let minDiff = Infinity;
    let maxDiff = -Infinity;
    let brightCount = 0;

    const marginX = Math.round(w * 0.02);
    const marginY = Math.round(h * 0.02);
    for (let y = marginY; y < h - marginY; y += 1) {
      for (let x = marginX; x < w - marginX; x += 1) {
        if (luma[y * w + x] >= thresh) {
          brightCount += 1;
          const s = x + y;
          const d = x - y;
          if (s < minSum) { minSum = s; tl = { x: x / w, y: y / h }; }
          if (s > maxSum) { maxSum = s; br = { x: x / w, y: y / h }; }
          if (d > maxDiff) { maxDiff = d; tr = { x: x / w, y: y / h }; }
          if (d < minDiff) { minDiff = d; bl = { x: x / w, y: y / h }; }
        }
      }
    }

    const ratio = brightCount / (w * h);
    if (ratio < 0.12 || ratio > 0.92 || !tl || !tr || !br || !bl) {
      return defaultCorners;
    }
    return [tl, tr, br, bl];
  } catch {
    return defaultCorners;
  }
}

/**
 * Warps a source canvas using 4 normalized corners [TL, TR, BR, BL] into a clean rectangular receipt,
 * returning both a color/grayscale preview DataURL and an OCR-enhanced high-contrast DataURL.
 */
export function warpPerspectiveReceipt(sourceCanvas, cornersNorm, options = {}) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const srcPts = cornersNorm.map((c) => [c.x * srcW, c.y * srcH]);

  const topW = Math.hypot(srcPts[1][0] - srcPts[0][0], srcPts[1][1] - srcPts[0][1]);
  const botW = Math.hypot(srcPts[2][0] - srcPts[3][0], srcPts[2][1] - srcPts[3][1]);
  const leftH = Math.hypot(srcPts[3][0] - srcPts[0][0], srcPts[3][1] - srcPts[0][1]);
  const rightH = Math.hypot(srcPts[2][0] - srcPts[1][0], srcPts[2][1] - srcPts[1][1]);

  const targetW = Math.min(1100, Math.max(760, Math.round(Math.max(topW, botW))));
  const estAspect = Math.max(1.15, Math.min(2.1, Math.max(leftH, rightH) / Math.max(1, Math.max(topW, botW))));
  const targetH = Math.round(targetW * estAspect);

  const dstPts = [
    [0, 0],
    [targetW - 1, 0],
    [targetW - 1, targetH - 1],
    [0, targetH - 1]
  ];

  const H = computeHomography(dstPts, srcPts);
  const srcCtx = sourceCanvas.getContext('2d');
  const srcImg = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const createCanvas = options.createCanvas || ((w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  });

  const outCanvas = createCanvas(targetW, targetH);
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(targetW, targetH);
  const outData = outImg.data;

  const ocrCanvas = createCanvas(targetW, targetH);
  const ocrCtx = ocrCanvas.getContext('2d');
  const ocrImg = ocrCtx.createImageData(targetW, targetH);
  const ocrData = ocrImg.data;
  const grayBuf = new Uint8Array(targetW * targetH);

  if (!H) {
    outCtx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    ocrCtx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    return { outCanvas, ocrCanvas };
  }

  for (let y = 0; y < targetH; y += 1) {
    for (let x = 0; x < targetW; x += 1) {
      const denom = H[6] * x + H[7] * y + H[8];
      const u = (H[0] * x + H[1] * y + H[2]) / denom;
      const v = (H[3] * x + H[4] * y + H[5]) / denom;

      const dstIdx = (y * targetW + x) * 4;
      if (u < 0 || u >= srcW - 1 || v < 0 || v >= srcH - 1) {
        outData[dstIdx] = 255;
        outData[dstIdx + 1] = 255;
        outData[dstIdx + 2] = 255;
        outData[dstIdx + 3] = 255;
        grayBuf[y * targetW + x] = 255;
        continue;
      }

      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const dx = u - x0;
      const dy = v - y0;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      const w00 = (1 - dx) * (1 - dy);
      const w10 = dx * (1 - dy);
      const w01 = (1 - dx) * dy;
      const w11 = dx * dy;

      const r = Math.round(srcImg[i00] * w00 + srcImg[i10] * w10 + srcImg[i01] * w01 + srcImg[i11] * w11);
      const g = Math.round(srcImg[i00 + 1] * w00 + srcImg[i10 + 1] * w10 + srcImg[i01 + 1] * w01 + srcImg[i11 + 1] * w11);
      const b = Math.round(srcImg[i00 + 2] * w00 + srcImg[i10 + 2] * w10 + srcImg[i01 + 2] * w01 + srcImg[i11 + 2] * w11);

      outData[dstIdx] = r;
      outData[dstIdx + 1] = g;
      outData[dstIdx + 2] = b;
      outData[dstIdx + 3] = 255;

      grayBuf[y * targetW + x] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  // Soft local-background-normalized grayscale (preserves anti-aliasing for Tesseract LSTM)
  const integral = new Int32Array((targetW + 1) * (targetH + 1));
  for (let y = 0; y < targetH; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < targetW; x += 1) {
      rowSum += grayBuf[y * targetW + x];
      integral[(y + 1) * (targetW + 1) + (x + 1)] = integral[y * (targetW + 1) + (x + 1)] + rowSum;
    }
  }

  const radius = Math.max(18, Math.round(targetW / 24));
  for (let y = 0; y < targetH; y += 1) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(targetH - 1, y + radius);
    for (let x = 0; x < targetW; x += 1) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(targetW - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[(y2 + 1) * (targetW + 1) + (x2 + 1)] -
        integral[y1 * (targetW + 1) + (x2 + 1)] -
        integral[(y2 + 1) * (targetW + 1) + x1] +
        integral[y1 * (targetW + 1) + x1];
      const localMean = sum / count;
      const val = grayBuf[y * targetW + x];
      // Normalize relative to local paper brightness: paper -> 255, dark ink -> 0..60
      let norm = localMean > 10 ? (val / localMean) * 245 : val;
      // Gentle S-curve contrast boost without destroying thin strokes
      if (norm > 218) norm = 255;
      else if (norm < 130) norm = Math.max(0, norm * 0.55);
      else norm = ((norm - 130) / 88) * 185 + 70;
      const enhanced = Math.min(255, Math.max(0, Math.round(norm)));
      const idx = (y * targetW + x) * 4;
      ocrData[idx] = enhanced;
      ocrData[idx + 1] = enhanced;
      ocrData[idx + 2] = enhanced;
      ocrData[idx + 3] = 255;
    }
  }
  ocrCtx.putImageData(ocrImg, 0, 0);

  return { outCanvas, ocrCanvas };
}
