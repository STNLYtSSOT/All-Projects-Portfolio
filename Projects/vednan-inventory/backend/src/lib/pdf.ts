/**
 * Writes a PDF of any length without holding up everyone else and without filling the memory.
 *
 * The document is composed twice: once without drawing, to count the pages for "Page 3 of 40",
 * and once for real, where each finished page leaves the memory at once. In between rows it
 * steps aside (`breathe`) so other people's requests are answered while a long file is made,
 * and long files are made one after the other.
 */
import PDFDocument from 'pdfkit';
import { FONT, FONT_BOLD } from './export.ts';

type Doc = InstanceType<typeof PDFDocument>;

export interface Sheet {
  /** Draws. Does nothing in the counting round. */
  pen: Doc;
  /** Measures text (widthOfString, heightOfString), in both rounds. */
  doc: Doc;
  newPage: () => void;
  /** Every few rows, or right now. */
  breathe: (now?: boolean) => Promise<void>;
}

/** Row heights are the slow part, and the same in both rounds. */
export const remember = <A, R>(work: (a: A) => R) => {
  const known = new Map<A, R>();
  return (a: A): R => {
    if (!known.has(a)) known.set(a, work(a));
    return known.get(a)!;
  };
};

const BREATHE_EVERY = 10;
let queue: Promise<unknown> = Promise.resolve();

export function writePdf(options: PDFKit.PDFDocumentOptions, compose: (sheet: Sheet) => Promise<void>, footer: (doc: Doc, page: number, pages: number) => void): Promise<Buffer> {
  const mine = queue.then(() => write(options, compose, footer));
  queue = mine.catch(() => undefined);
  return mine;
}

async function write(options: PDFKit.PDFDocumentOptions, compose: (sheet: Sheet) => Promise<void>, footer: (doc: Doc, page: number, pages: number) => void) {
  const doc = new PDFDocument(options);
  doc.registerFont('body', FONT);
  doc.registerFont('bold', FONT_BOLD);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  let steps = 0;
  const breathe = async (now = false) => {
    if (now || ++steps % BREATHE_EVERY === 0) await new Promise((r) => setImmediate(r));
  };

  let pages = 1;
  const nothing: Doc = new Proxy({} as Doc, { get: () => () => nothing });
  await compose({ pen: nothing, doc, newPage: () => void pages++, breathe });

  let page = 1;
  const finishPage = () => {
    // Writing inside the bottom margin would otherwise start a new page.
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    footer(doc, page, pages);
    doc.page.margins.bottom = margin;
  };
  await compose({
    pen: doc,
    doc,
    newPage: () => {
      finishPage();
      doc.addPage();
      page++;
    },
    breathe,
  });
  finishPage();
  doc.end();
  return done;
}
