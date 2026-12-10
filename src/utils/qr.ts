import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { getContrastRatio, getRelativeLuminance, isValidHexColor } from '@shared/utils';

export type QrErrorCorrection = 'M' | 'Q' | 'H';

export interface QrRenderOptions {
  payload: string;
  sizePx?: number;
  foreground?: string;
  background?: string;
  errorCorrection?: QrErrorCorrection;
  marginModules?: number;
  logoDataUrl?: string | null;
}

export interface QrContrastCheck {
  ratio: number;
  isInverted: boolean;
  warning: string | null;
}

export function evaluateQrContrast(foreground: string, background: string): QrContrastCheck {
  if (!isValidHexColor(foreground) || !isValidHexColor(background)) {
    return { ratio: 1, isInverted: false, warning: 'Invalid hex color format.' };
  }
  const ratio = getContrastRatio(foreground, background);
  const fgLum = getRelativeLuminance(foreground);
  const bgLum = getRelativeLuminance(background);
  const isInverted = fgLum > bgLum;

  if (ratio < 4.5) {
    return {
      ratio,
      isInverted,
      warning: `Low contrast (${ratio}:1). Use high contrast (at least 4.5:1) so phone cameras scan reliably.`,
    };
  }
  if (isInverted) {
    return {
      ratio,
      isInverted,
      warning: 'Inverted colors (light modules on dark background) fail on some older QR scanners. Prefer dark on white.',
    };
  }
  return { ratio, isInverted, warning: null };
}

export async function generateQrSvg(options: QrRenderOptions): Promise<string> {
  const fg = options.foreground ?? '#0F172A';
  const bg = options.background ?? '#FFFFFF';
  const margin = Math.max(4, options.marginModules ?? 4);
  const ec: QrErrorCorrection = options.logoDataUrl ? 'H' : (options.errorCorrection ?? 'M');

  return QRCode.toString(options.payload, {
    type: 'svg',
    errorCorrectionLevel: ec,
    margin,
    color: { dark: fg, light: bg },
    width: options.sizePx ?? 1024,
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load center logo image'));
    img.src = src;
  });
}

export async function generateQrPngDataUrl(options: QrRenderOptions): Promise<{
  dataUrl: string;
  verifiedDecode: boolean;
  decodedText: string | null;
}> {
  const size = options.sizePx ?? 1024;
  const fg = options.foreground ?? '#0F172A';
  const bg = options.background ?? '#FFFFFF';
  const margin = Math.max(4, options.marginModules ?? 4);
  const ec: QrErrorCorrection = options.logoDataUrl ? 'H' : (options.errorCorrection ?? 'M');

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  await QRCode.toCanvas(canvas, options.payload, {
    errorCorrectionLevel: ec,
    margin,
    width: size,
    color: { dark: fg, light: bg },
  });

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.imageSmoothingEnabled = false;

  if (options.logoDataUrl) {
    const logoImg = await loadImage(options.logoDataUrl);
    const boxSize = Math.round(size * 0.18);
    const pad = Math.round(size * 0.02);
    const x = Math.round((size - boxSize) / 2);
    const y = Math.round((size - boxSize) / 2);

    ctx.fillStyle = bg;
    ctx.fillRect(x - pad, y - pad, boxSize + pad * 2, boxSize + pad * 2);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(logoImg, x, y, boxSize, boxSize);
  }

  // Decode back immediately to verify scan fidelity
  const imgData = ctx.getImageData(0, 0, size, size);
  const decoded = jsQR(imgData.data, size, size);
  const decodedText = decoded?.data ?? null;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    verifiedDecode: decodedText === options.payload,
    decodedText,
  };
}

export async function decodeQrFromImageSource(src: string): Promise<string | null> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = jsQR(imgData.data, canvas.width, canvas.height);
  return decoded?.data ?? null;
}

export function triggerDownload(blobOrDataUrl: Blob | string, filename: string): void {
  const url = typeof blobOrDataUrl === 'string' ? blobOrDataUrl : URL.createObjectURL(blobOrDataUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof blobOrDataUrl !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
