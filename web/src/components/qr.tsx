// QR codes for join links, as the phone app draws them (app/lib/ui/qr.dart): dark on white in light and dark mode alike, since a
// phone camera reads that best, with error correction M and the four-module quiet zone the QR standard asks for. The modules come
// from qrcode-generator (Kazuhiko Arase's, whose code the phone app's qr package is ported from). Nothing in them moves.
import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { cn } from '@/lib/cn';

const INK = '#0E0E11';
const PAPER = '#FFFFFF';
/** The quiet zone around the code, in modules. */
const QUIET = 4;

/** The code for [data] (a join link: plain ASCII), as n by n modules. */
export function qrModules(data: string): { n: number; dark: (row: number, col: number) => boolean } {
  const q = qrcode(0, 'M');
  q.addData(data, 'Byte');
  q.make();
  return { n: q.getModuleCount(), dark: (r, c) => q.isDark(r, c) };
}

/** The dark modules as one SVG path, a rectangle for each run of them along a row, in module units with the quiet zone included. */
export function qrPath(data: string): { size: number; d: string } {
  const { n, dark } = qrModules(data);
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; ) {
      if (!dark(r, c)) {
        c++;
        continue;
      }
      let end = c;
      while (end < n && dark(r, end)) end++;
      d += `M${c + QUIET} ${r + QUIET}h${end - c}v1h${c - end}z`;
      c = end;
    }
  }
  return { size: n + 2 * QUIET, d };
}

/** A join link's QR code on a white square with rounded corners. [label] says what it is for, for a screen reader. */
export function QrCode({ data, label, className }: { data: string; label: string; className?: string }) {
  const { size, d } = useMemo(() => qrPath(data), [data]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={cn('block rounded-xl', className)}>
      <rect width={size} height={size} fill={PAPER} />
      <path d={d} fill={INK} />
    </svg>
  );
}

/** Draws [data]'s code into a [side] square at (x, y), quiet zone included, each module snapped to whole pixels so none leave a seam. */
function paintQr(g: CanvasRenderingContext2D, data: string, x: number, y: number, side: number) {
  const { n, dark } = qrModules(data);
  const cell = side / (n + 2 * QUIET);
  const at = (i: number) => Math.round(i * cell);
  g.fillStyle = PAPER;
  g.fillRect(x, y, side, side);
  g.fillStyle = INK;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!dark(r, c)) continue;
      const x0 = at(c + QUIET);
      const y0 = at(r + QUIET);
      g.fillRect(x + x0, y + y0, at(c + QUIET + 1) - x0, at(r + QUIET + 1) - y0);
    }
  }
}

/** [text] in at most two lines of [width], the second cut short with "…" when it runs over. */
function lines(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width <= width || !line) line = next;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  if (out.length <= 2) return out;
  let last = out.slice(1).join(' ');
  while (last.length > 1 && g.measureText(`${last}…`).width > width) last = last.slice(0, -1).trimEnd();
  return [out[0]!, `${last}…`];
}

const SANS = 'Geist, ui-sans-serif, system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, Consolas, monospace';

/**
 * The QR code as a picture to share, 1080 by 1350 (a phone screen's shape): the code, what it is for, the tuition, and the code to type.
 * The phone app's qrPicture, line for line. The app's own fonts are waited for first, or the canvas would quietly use another.
 */
export async function qrPicture(o: { data: string; title: string; subtitle: string; code: string }): Promise<Blob> {
  await Promise.all(['700 56px Geist', '500 38px Geist', '400 30px Geist', '700 52px "Geist Mono"'].map((f) => document.fonts.load(f).catch(() => [])));
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot draw the picture.');
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  paintQr(g, o.data, 150, 90, 780);
  g.textAlign = 'center';
  g.textBaseline = 'top';
  let y = 900;
  const write = (text: string, size: number, weight: number, colour: string, after: number, family = SANS) => {
    g.font = `${weight} ${size}px ${family}`;
    g.fillStyle = colour;
    for (const l of lines(g, text, W - 160)) {
      g.fillText(l, W / 2, y);
      y += size * 1.2;
    }
    y += after;
  };
  write(o.title, 56, 700, INK, 18);
  write(o.subtitle, 38, 500, '#5B5B66', 34);
  write('Scan with your phone camera, or type the code', 30, 400, '#5B5B66', 10);
  // The code, spaced out a little as the phone app spaces it: drawn a letter at a time, as not every browser spaces canvas text.
  g.font = `700 52px ${MONO}`;
  g.fillStyle = INK;
  g.textAlign = 'left';
  const gap = 4;
  const widths = [...o.code].map((ch) => g.measureText(ch).width);
  let x = (W - (widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1))) / 2;
  [...o.code].forEach((ch, i) => {
    g.fillText(ch, x, y);
    x += widths[i]! + gap;
  });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be made.'))), 'image/png'));
}

/** Saves [blob] as a file named [name], as a browser saves a download. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
