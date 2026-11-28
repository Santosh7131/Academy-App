// Pictures of a question paper's pages, made in the browser the way the Android app makes them on the phone: a PDF's pages drawn
// 1600 px wide (pdf_pages.dart), a photo cut down to 1600 px wide (page_pictures.dart), then each sent straight to storage. And the
// figure of a question, cut out of its page or taken from a picture, as a PNG.
import { api, ApiError, putToStorage } from './api';
import { forEachLimited } from './pool';

/** The most pages one paper has. */
export const MAX_PAPER_PAGES = 20;

/** How wide a page picture is: wide enough for AI to read small print, small enough to send quickly. */
const PAGE_WIDTH = 1600;

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new ApiError(0, 'picture', 'The picture could not be made. Try again.'))), type, quality),
  );
}

// ---------------------------------------------------------------- PDFs

type PdfJs = typeof import('pdfjs-dist');
let pdfjsLoading: Promise<PdfJs> | null = null;

/** pdf.js, loaded the first time a PDF is opened: it is large, and most pages never need it. */
function pdfjs(): Promise<PdfJs> {
  return (pdfjsLoading ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  }));
}

/** Where pdf.js finds its font maps, fonts and image decoders (vite.config.ts serves them, and the build copies them in). */
const PDF_DATA = `${import.meta.env.BASE_URL}pdfjs/`;

/** Opens a PDF; [close] lets go of it and its worker. */
async function openPdf(file: Blob) {
  const lib = await pdfjs();
  // pdf.js takes the bytes over, so every opening reads the file afresh.
  const data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({
    data,
    cMapUrl: `${PDF_DATA}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDF_DATA}standard_fonts/`,
    wasmUrl: `${PDF_DATA}wasm/`,
    iccUrl: `${PDF_DATA}iccs/`,
  });
  try {
    return { doc: await task.promise, close: () => task.destroy() };
  } catch (e) {
    void task.destroy();
    throw e;
  }
}

/** How many pages a PDF has. Throws when it cannot be opened. */
export async function pdfPageCount(file: Blob): Promise<number> {
  const { doc, close } = await openPdf(file);
  try {
    return doc.numPages;
  } finally {
    await close();
  }
}

/** A PDF's first [limit] pages as JPEGs 1600 px wide on white. [progress] hears of each page as it starts. */
export async function renderPdfPages(file: Blob, limit = MAX_PAPER_PAGES, progress?: (page: number, of: number) => void): Promise<Blob[]> {
  const { doc, close } = await openPdf(file);
  try {
    const n = Math.min(doc.numPages, limit);
    const out: Blob[] = [];
    for (let i = 1; i <= n; i++) {
      progress?.(i, n);
      const page = await doc.getPage(i);
      try {
        const viewport = page.getViewport({ scale: PAGE_WIDTH / page.getViewport({ scale: 1 }).width });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport, background: '#ffffff' }).promise;
        out.push(await toBlob(canvas, 'image/jpeg', 0.8));
        // A page picture is large: let it go before drawing the next.
        canvas.width = canvas.height = 0;
      } finally {
        page.cleanup();
      }
    }
    return out;
  } finally {
    await close();
  }
}

// ---------------------------------------------------------------- photos

/** A picture the browser can draw, turned the way the camera held it. Throws a plain message for a file it cannot open (an iPhone HEIC in most browsers). */
async function bitmapOf(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ApiError(0, 'picture', `"${file.name}" could not be opened. Use a JPEG or PNG picture.`);
  }
}

function draw(bmp: ImageBitmap, maxWidth: number, white: boolean): HTMLCanvasElement {
  const scale = Math.min(1, maxWidth / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const g = canvas.getContext('2d')!;
  if (white) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** A photo of one page: at most 1600 px wide, as a JPEG. */
export async function photoPage(file: File): Promise<Blob> {
  const bmp = await bitmapOf(file);
  try {
    return await toBlob(draw(bmp, PAGE_WIDTH, true), 'image/jpeg', 0.85);
  } finally {
    bmp.close();
  }
}

/** A picture of a figure chosen from the computer: at most 1600 px wide, as a PNG (a drawing stays sharp). */
export async function figureFromFile(file: File): Promise<Blob> {
  const bmp = await bitmapOf(file);
  try {
    return await toBlob(draw(bmp, PAGE_WIDTH, true), 'image/png');
  } finally {
    bmp.close();
  }
}

// ---------------------------------------------------------------- sending

export type PageUpload = { page_no: number; put_url: string };

/** Sends every page of a new paper to storage, three at a time, and tells the server each one arrived. */
export async function uploadPages(paperId: string, uploads: PageUpload[], pages: Blob[], onPage?: (done: number, of: number) => void) {
  let done = 0;
  await forEachLimited(uploads, 3, async (u) => {
    const page = pages[u.page_no - 1];
    if (!page) throw new ApiError(0, 'picture', `Page ${u.page_no} is missing. Add the paper again.`);
    await putToStorage(u.put_url, page, 'image/jpeg');
    await api.post(`/teacher/papers/${paperId}/pages/${u.page_no}/uploaded`);
    done++;
    onPage?.(done, uploads.length);
  });
}

/** Sends a figure to storage; the key it is kept under, for the question. */
export async function uploadFigure(png: Blob): Promise<string> {
  const up = await api.post<{ key: string; put_url: string }>('/teacher/uploads', { size: png.size, type: 'png' });
  await putToStorage(up.put_url, png, 'image/png');
  return up.key;
}

// ---------------------------------------------------------------- page pictures

/**
 * A page picture from storage, loaded so it can be cut. Storage allows that from any site, but only on a request that says which site
 * it comes from: the same picture already on screen was fetched without saying, and the browser would hand back that kept copy, which
 * a cut is refused. So it is fetched afresh, past the browser's cache, and read from a copy in this page.
 */
export async function loadImage(url: string): Promise<HTMLImageElement> {
  const failed = () => new ApiError(0, 'picture', 'The page did not load. Try again.');
  let blob: Blob;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw failed();
    blob = await res.blob();
  } catch {
    throw failed();
  }
  const local = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(failed());
      img.src = local;
    });
  } finally {
    // The picture is read once it has loaded; the copy's address is not needed after that.
    URL.revokeObjectURL(local);
  }
}

/** The part of a page picture inside [box] (fractions of the page), as a PNG. [margin] adds room round it as a fraction of the page. */
export async function cutOut(img: HTMLImageElement, box: readonly [number, number, number, number], margin = 0): Promise<Blob> {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
  const x0 = Math.round(clamp(box[0] - margin) * W);
  const y0 = Math.round(clamp(box[1] - margin) * H);
  const x1 = Math.round(clamp(box[2] + margin) * W);
  const y1 = Math.round(clamp(box[3] + margin) * H);
  if (x1 - x0 < 4 || y1 - y0 < 4) throw new ApiError(0, 'picture', 'That cut is too small. Draw a bigger box round the figure.');
  const canvas = document.createElement('canvas');
  canvas.width = x1 - x0;
  canvas.height = y1 - y0;
  canvas.getContext('2d')!.drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return toBlob(canvas, 'image/png');
}
