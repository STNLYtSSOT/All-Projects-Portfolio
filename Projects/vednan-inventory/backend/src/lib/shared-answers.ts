/**
 * Several people often open the same screen within seconds of each other. The answer is worked
 * out once and shared, instead of asking the (small) database again for each of them.
 *
 * Nobody sees old figures because of it: every change made through this server throws all
 * shared answers away before the person who made it gets their reply. The time limit only
 * matters for changes made elsewhere: the import and restore commands, or the few seconds
 * during an update when the old and the new server both run.
 */
import type { EndpointName } from '@vednan/shared';
import type { Db, Tx } from '../db/client.ts';

/** Lists and figures that are the same for everyone with the same role, and that opening does not record. */
export const SHARED = new Set<EndpointName>([
  'dashboardSummary', 'lowStockAlerts', 'placeStockAlerts', 'expiringAlerts',
  'listProducts', 'getProduct', 'listProductBatches', 'listProductMovements', 'listProductPlaces', 'listStock',
  'listSuppliers', 'getSupplier', 'supplierStatement',
  'listInvoices', 'listPayments', 'listCheques', 'listIssues', 'listTransfers',
  'listLocations', 'listCategories', 'listBanks',
]);

/** Requests that are not GET, yet change nothing that is in a shared answer. */
export const CHANGES_NOTHING = new Set<EndpointName>(['login', 'logout', 'changePin', 'changePassword', 'startMfaSetup', 'confirmMfaSetup', 'previewIssue', 'turnOnPhoneAlerts', 'turnOffPhoneAlerts', 'testPhoneAlerts']);

const MOST = 300;

export class SharedAnswers<T> {
  private kept = new Map<string, { until: number; answer: Promise<T> }>();
  constructor(private keepMs: number) {}

  get(key: string, make: () => Promise<T>): Promise<T> {
    if (!this.keepMs) return make();
    const now = Date.now();
    const found = this.kept.get(key);
    if (found && found.until > now) return found.answer;
    this.kept.delete(key);
    // Oldest first out, so odd searches cannot fill the memory.
    if (this.kept.size >= MOST) this.kept.delete(this.kept.keys().next().value!);
    const entry = { until: now + this.keepMs, answer: make() };
    this.kept.set(key, entry);
    // A failure is never shared with those who come later.
    entry.answer.catch(() => this.kept.get(key) === entry && this.kept.delete(key));
    return entry.answer;
  }

  /** Something changed. Answers still being worked out are forgotten too: they may have read the old state. */
  forget() {
    this.kept.clear();
  }
}

const forDb = new WeakMap<object, SharedAnswers<unknown>>();

/** Switched on by the server for its own connection. The command line tools and the tests' second databases never share. */
export function shareAnswersOf(db: Db, keepMs: number) {
  const answers = new SharedAnswers<unknown>(keepMs);
  forDb.set(db, answers);
  return answers;
}

/**
 * Figures that several screens are built from, such as the stock of every product. Inside a
 * transaction (a different `db`) it always asks the database. Do not change what you get back.
 */
export function shared<R>(db: Db | Tx, key: string, make: () => Promise<R>): Promise<R> {
  return (forDb.get(db)?.get(`figures:${key}`, make) ?? make()) as Promise<R>;
}
