/** Download a report file (Excel or PDF from the API; the demo serves CSV). */
import { API_PREFIX, buildPath, contract, type ReportName } from '@vednan/shared';
import { ApiClientError } from './api.ts';

const BASE = import.meta.env.VITE_API_URL ?? API_PREFIX;

export async function downloadReport(name: ReportName, format: 'xlsx' | 'pdf', query: Record<string, string | undefined>) {
  const sp = new URLSearchParams({ format });
  for (const [k, v] of Object.entries(query)) if (v) sp.set(k, v);
  const res = await fetch(`${BASE}${buildPath(contract.getReport.path, { name })}?${sp}`, { credentials: 'include' });
  if (!res.ok) throw new ApiClientError(res.status, 'INTERNAL', `Export failed (${res.status})`);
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
