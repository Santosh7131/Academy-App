// A question's text as the Android app draws it (app/lib/ui/math_text.dart): maths between $ signs set by KaTeX, tables written
// in the text (a heading row, a line of dashes, then a row a line, cells between | marks) drawn as tables, and the rest as plain
// text. Only KaTeX's own output is put in as markup (trust off, so no links or commands that reach outside); everything the
// question says is React text. A formula KaTeX cannot read shows as its source, so a typo never blanks out a question.
import katex from 'katex';
import 'katex/dist/katex.min.css';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const TEX = /\$([^$]+)\$/g;

/** $$...$$, LaTeX's form for a formula on a line of its own, drawn as $...$ is (a model slips into it now and then). */
const DOUBLED = /\$\$([^$]+)\$\$/g;

/** The line of dashes under a table's heading row: |---|---|, ---|--- or | :--- | :---: |. */
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** A table's rows of cells, the first row its heading. */
export type TextTable = string[][];

/** The cells of one row: the parts between its | marks, leaving alone a | inside a formula ($|x|$). The end marks may be left off. */
function cellsOf(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let inFormula = false;
  for (const ch of line) {
    if (ch === '$') inFormula = !inFormula;
    if (ch === '|' && !inFormula) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  if (cells.length > 1 && cells[0] === '') cells.shift();
  if (cells.length > 1 && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

/** The text cut into runs of text and the tables written in it. Text with no table is the one string, as it came. */
export function splitTables(source: string): (string | TextTable)[] {
  if (!source.includes('|')) return [source];
  const lines = source.split('\n');
  const parts: (string | TextTable)[] = [];
  let text: string[] = [];
  const endText = () => {
    // The blank lines round a table are the table's: the text keeps its own lines and nothing more.
    while (text.length && !text[0]!.trim()) text.shift();
    while (text.length && !text[text.length - 1]!.trim()) text.pop();
    if (text.length) parts.push(text.join('\n'));
    text = [];
  };
  let tables = 0;
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!;
    const heading = line.includes('|') && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]!) ? cellsOf(line) : [];
    if (heading.length < 2) {
      text.push(line);
      i++;
      continue;
    }
    const rows = [heading];
    let j = i + 2;
    for (; j < lines.length && lines[j]!.includes('|') && lines[j]!.trim(); j++) rows.push(cellsOf(lines[j]!));
    // Every row as wide as the widest, so a row given a cell short still lines up.
    const width = Math.max(...rows.map((r) => r.length));
    endText();
    parts.push(rows.map((r) => [...r, ...Array<string>(width - r.length).fill('')]));
    tables++;
    i = j;
  }
  endText();
  return tables === 0 ? [source] : parts;
}

/**
 * A question that starts with its group's passage (long paragraphs, often under a "Case study" heading, a blank line, the question
 * last), as the passage and the question apart; null for any other question, or one with a table.
 */
export function passageOf(source: string): { passage: string; question: string } | null {
  const paras = source
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const before = paras.length >= 2 ? paras.slice(0, -1).join('\n\n') : '';
  const last = paras[paras.length - 1] ?? '';
  if (before.length < 100 || before.includes('|') || last.includes('|')) return null;
  return { passage: before, question: last };
}

/** The text for a preview a line or two long: tables run into the line, and a case study's question before its passage. */
export function previewOf(source: string): string {
  const inLine = (s: string) => {
    const parts = splitTables(s);
    if (parts.length === 1 && typeof parts[0] === 'string') return s;
    return parts
      .map((p) =>
        typeof p === 'string'
          ? p
          : p
              .filter((r) => r.some((c) => c.trim()))
              .map((r) => r.join(', '))
              .join('; '),
      )
      .join(' ');
  };
  const p = passageOf(source);
  if (!p) return inLine(source);
  return `${p.question} · ${p.passage.replace(/\s*\n\s*/g, ' ')}`;
}

/** KaTeX's markup for one formula, or null when it cannot read it. */
export function texToHtml(tex: string): string | null {
  try {
    return katex.renderToString(tex, { throwOnError: true, trust: false, output: 'html', strict: 'ignore', maxExpand: 500 });
  } catch {
    return null;
  }
}

/** A run of text with its formulas set. A formula keeps the characters touching it on the same line ("(", "4,", "y-axis?"). */
function Inline({ source }: { source: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of source.matchAll(TEX)) {
    const at = m.index ?? 0;
    if (at > last) out.push(source.slice(last, at));
    const html = texToHtml(m[1]!);
    out.push(html === null ? <span key={k++}>{m[1]}</span> : <span key={k++} className="math" dangerouslySetInnerHTML={{ __html: html }} />);
    last = at + m[0].length;
  }
  if (last < source.length) out.push(source.slice(last));
  return <>{out}</>;
}

function Table({ rows }: { rows: TextTable }) {
  // A grid printed without headings comes with a blank heading row: that row is left out, and no row is shaded.
  const headed = rows[0]?.some((c) => c.trim()) ?? false;
  const shown = headed ? rows : rows.slice(1);
  if (!shown.length) return null;
  return (
    <div className="my-2 overflow-x-auto">
      <table className="border-collapse text-[0.95em]">
        <tbody>
          {shown.map((r, i) => (
            <tr key={i} className={headed && i === 0 ? 'bg-muted font-semibold' : undefined}>
              {r.map((c, j) => (
                <td key={j} className="max-w-60 border border-border px-2.5 py-1.5 align-middle">
                  <Inline source={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A question's (or an option's) text, with its maths and tables. [preview] runs it into one line for a list. */
export function MathText({ source, className, preview }: { source: string; className?: string; preview?: boolean }) {
  const text = source.replace(DOUBLED, (_, t: string) => `$${t}$`);
  if (preview) {
    return (
      <span className={className}>
        <Inline source={previewOf(text)} />
      </span>
    );
  }
  const parts = splitTables(text);
  return (
    <div className={cn('[&_.katex]:text-[1.06em]', className)}>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <div key={i} className="whitespace-pre-wrap">
            <Inline source={p} />
          </div>
        ) : (
          <Table key={i} rows={p} />
        ),
      )}
    </div>
  );
}
