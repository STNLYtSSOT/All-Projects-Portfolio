import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { getContainerBg } from '../lib/theme';
import LoadError from './LoadError';

interface BackupRun {
  run_id: number;
  started_by: string;
  status: 'success' | 'failed';
  started_at: string;
  finished_at: string;
  accounts: number | null;
  dues_payments: number | null;
  files: number | null;
  size_bytes: number | null;
  failed_step: string | null;
}

const HISTORY_LENGTH = 30;
// The database alerts Admins after the same wait (check_backup_arrived).
const LATE_AFTER_HOURS = 36;

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
const formatSize = (bytes: number | null) => (bytes === null ? '—' : `${(bytes / 1_000_000).toFixed(1)} MB`);

function formatDuration(run: BackupRun): string {
  const seconds = Math.max(0, Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000));
  return seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`;
}

function formatAge(iso: string, nowMs: number): string {
  const hours = Math.floor((nowMs - Date.parse(iso)) / 3_600_000);
  if (hours < 1) return 'less than an hour ago';
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

function StatusBadge({ run }: { run: BackupRun }) {
  const ok = run.status === 'success';
  return (
    <span className={`inline-block px-2 py-0.5 rounded-md text-2xs font-semibold whitespace-nowrap ${ok ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'}`}>
      {ok ? 'Completed' : 'Failed'}
    </span>
  );
}

/** Admin only. Shows whether the company's backups are arriving, and when. */
export default function BackupsView({ isDarkMode }: { isDarkMode: boolean }) {
  const [runs, setRuns] = useState<BackupRun[]>([]);
  const [lastGood, setLastGood] = useState<BackupRun | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      try {
        // The database returns these rows to Admins only.
        const newest = () => supabase.from('backup_runs').select('*').order('finished_at', { ascending: false });
        const [history, good] = await Promise.all([newest().limit(HISTORY_LENGTH), newest().eq('status', 'success').limit(1)]);
        if (history.error) throw history.error;
        if (good.error) throw good.error;
        if (!isCurrent) return;
        setRuns(history.data);
        setLastGood(good.data[0] ?? null);
        setLoadedAt(Date.now());
        setHasLoadError(false);
      } catch (err) {
        console.error('Failed loading backups:', err);
        if (isCurrent) setHasLoadError(true);
      }
    };
    load();
    return () => { isCurrent = false; };
  }, [reload]);

  const latest = runs[0];
  const isLate = !lastGood || loadedAt - Date.parse(lastGood.finished_at) > LATE_AFTER_HOURS * 3_600_000;
  const hasFailed = latest?.status === 'failed';
  const headline = hasFailed ? 'The latest backup failed' : isLate ? 'The backup is late' : 'The latest backup completed';
  const tone = hasFailed ? 'text-rose-500 bg-rose-500/10' : isLate ? 'text-amber-500 bg-amber-500/10' : 'text-emerald-500 bg-emerald-500/10';
  const containerBg = getContainerBg(isDarkMode);

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-ink">Backups</h2>
          <p className="text-sm text-soft mt-1">A locked copy of all records, accounts and documents, saved outside the app twice a day.</p>
        </div>
        <button type="button" onClick={() => setReload(n => n + 1)} className="shrink-0 px-3 py-2 rounded-xl border border-line text-xs font-semibold text-ink hover:bg-raised transition-colors cursor-pointer">Refresh</button>
      </div>

      {hasLoadError ? (
        <div className={`rounded-2xl border ${containerBg}`}>
          <LoadError message="The backups could not be loaded." onRetry={() => setReload(n => n + 1)} />
        </div>
      ) : !loadedAt ? (
        <p className="text-xs text-soft text-center py-8">Loading backups...</p>
      ) : (
        <>
          <section className={`p-4 sm:p-6 rounded-2xl border ${containerBg}`}>
            <div className="flex items-start gap-4">
              <span className={`h-11 w-11 shrink-0 grid place-items-center rounded-xl ${tone}`}>
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={hasFailed || isLate ? 'M12 8v5M12 16.5h.01M12 3l9.5 17h-19z' : 'M5 12.5l4.5 4.5L19 7.5'} />
                </svg>
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink">{headline}</h3>
                {lastGood ? (
                  <p className="text-sm text-soft mt-1">
                    {hasFailed || isLate ? 'Last good backup: ' : ''}
                    <span className="font-semibold text-ink">{formatDate(lastGood.finished_at)}, {formatTime(lastGood.finished_at)}</span>
                    {' '}({formatAge(lastGood.finished_at, loadedAt)})
                  </p>
                ) : <p className="text-sm text-soft mt-1">No backup has been saved yet.</p>}
                {hasFailed && latest.failed_step && <p className="text-sm text-soft mt-1">It stopped at: {latest.failed_step}</p>}
              </div>
            </div>

            {lastGood && (
              <dl className="tabular grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-line">
                {[
                  ['Accounts', lastGood.accounts ?? '—'],
                  ['Dues payments', lastGood.dues_payments ?? '—'],
                  ['Documents and photos', lastGood.files ?? '—'],
                  ['Size', formatSize(lastGood.size_bytes)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-2xs text-soft">{label}</dt>
                    <dd className="text-lg font-bold text-ink mt-0.5">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <section className={`p-4 sm:p-6 rounded-2xl border ${containerBg}`}>
            <h3 className="text-sm font-bold text-ink">Recent backups</h3>
            <p className="text-xs text-soft mt-1 mb-4">Due at about 02:17 and 13:43 GMT each day, but they can start several hours late. Admins get an alert if one fails, or if none is saved for {LATE_AFTER_HOURS} hours.</p>
            {runs.length === 0 ? <p className="text-xs text-soft text-center py-6">No backups yet.</p> : (
              <ul className="tabular divide-y divide-line">
                {runs.map(run => (
                  <li key={run.run_id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{formatDate(run.finished_at)}, {formatTime(run.finished_at)}</p>
                      <p className="text-xs text-soft mt-0.5">
                        {run.started_by === 'schedule' ? 'Automatic' : 'Started by hand'}
                        {run.status === 'success' ? `, took ${formatDuration(run)}` : run.failed_step ? `, stopped at: ${run.failed_step}` : ''}
                      </p>
                    </div>
                    <StatusBadge run={run} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
