// apps/api/src/services/fileContent.js
// Checks and prepares uploads, and turns pages into images for the app.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import sharp from 'sharp';
import { HttpError } from '../lib/errors.js';

const MAX_PAGES = 100;
const PAGE_WIDTH = 1600;
const pdfFolder = join(dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json'))), '/');

const openPdf = (bytes) =>
  getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: join(pdfFolder, 'standard_fonts/'),
    cMapUrl: join(pdfFolder, 'cmaps/'),
    cMapPacked: true,
    wasmUrl: join(pdfFolder, 'wasm/'),
    isEvalSupported: false,
    verbosity: 0,
  });

async function readPdf(bytes) {
  const task = openPdf(bytes);
  try {
    const { numPages } = await task.promise;
    if (numPages > MAX_PAGES) throw new Error('Too many pages');
    return { kind: 'PDF', pages: numPages, bytes };
  } finally {
    await task.destroy();
  }
}

// Saving the image again proves it is an image, and removes hidden details such as where it was taken
async function readImage(bytes) {
  const image = sharp(bytes, { limitInputPixels: 100_000_000 });
  const { format } = await image.metadata();
  if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('Unknown image format');
  const clean = await image
    .rotate()
    .resize(3000, 3000, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90 })
    .toBuffer();
  return { kind: 'IMAGE', pages: 1, bytes: clean };
}

export async function readUpload(bytes) {
  try {
    return bytes.subarray(0, 5).toString('latin1') === '%PDF-' ? await readPdf(bytes) : await readImage(bytes);
  } catch {
    throw new HttpError(400, 'INVALID_FILE');
  }
}

// One page as a JPEG. The app never gets the PDF itself, so nothing has to be saved on the phone.
export async function renderPage(kind, bytes, number) {
  if (kind === 'IMAGE') {
    const { width, height } = await sharp(bytes).metadata();
    return { width, height, jpeg: bytes };
  }
  const task = openPdf(bytes);
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(number);
    const original = page.getViewport({ scale: 1 });
    // Very long pages are made narrower, so they don't use too much memory
    const scale = Math.min(PAGE_WIDTH / original.width, 5000 / original.height);
    const viewport = page.getViewport({ scale });
    const width = Math.ceil(viewport.width);
    const height = Math.ceil(viewport.height);
    const { canvas, context } = pdf.canvasFactory.create(width, height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return { width, height, jpeg: canvas.toBuffer('image/jpeg', 88) };
  } finally {
    await task.destroy();
  }
}
