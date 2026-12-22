/** Download a report or the register book (Excel or PDF from the API; the demo serves CSV). */
import { API_PREFIX, buildPath, contract, type ReportName } from '@vednan/shared';
import { ApiClientError } from './api.ts';

const BASE = import.meta.env.VITE_API_URL ?? API_PREFIX;

type Format = 'xlsx' | 'pdf';
type Query = Record<string, string | undefined>;

export const downloadReport = (name: ReportName, format: Format, query: Query) => download(buildPath(contract.getReport.path, { name }), name, format, query);

/** All three registers with their payment details, as one file. */
export const downloadRegisters = (format: Format, query: Query) => download(contract.registerBook.path, 'purchase-register', format, query);

async function download(path: string, name: string, format: Format, query: Query) {
  const sp = new URLSearchParams({ format });
  for (const [k, v] of Object.entries(query)) if (v) sp.set(k, v);
  const res = await fetch(`${BASE}${path}?${sp}`, { credentials: 'include' });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiClientError(res.status, (body?.error?.code ?? 'INTERNAL') as never, body?.error?.message ?? `Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `${name}.${format}`;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
