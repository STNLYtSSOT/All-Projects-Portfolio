import { supabase } from '../supabaseClient';
import type { NotificationRow } from '../components/useNotifications';

/** Where a notification should take the member. */
export interface NavDestination {
  /** A dashboard tab key, e.g. 'trans-dues' or 'logs-minutes'. */
  tab: string;
  /** For messages: the sender, so their conversation opens directly. */
  messageUserId?: string;
  /** For documents: open the archive view instead of the live list. */
  openArchive?: boolean;
}

/**
 * Works out which page a notification is about.
 *
 * Most categories map straight to a tab. A few need one small lookup
 * because the notification only stores the related row's id:
 *   - new_message      -> who sent it (opens that conversation)
 *   - document_uploaded -> minutes or records
 *   - ledger_updated    -> capital or liabilities
 * If a lookup fails (row deleted, no access), it falls back to the
 * closest sensible page rather than doing nothing.
 */
export async function resolveNotificationDestination(n: NotificationRow): Promise<NavDestination> {
  try {
    switch (n.category) {
      case 'new_message': {
        if (n.related_id) {
          const { data } = await supabase
            .from('messages')
            .select('sender_id')
            .eq('id', n.related_id)
            .maybeSingle();
          if (data?.sender_id) return { tab: 'messages', messageUserId: data.sender_id };
        }
        return { tab: 'messages' };
      }

      case 'dues_logged':
      case 'dues_removed':
        return { tab: 'trans-dues' };

      case 'portfolio_logged':
      case 'price_alert':
        return { tab: 'trans-portfolio' };

      case 'document_uploaded': {
        if (n.related_id) {
          const { data } = await supabase
            .from('corporate_documents')
            .select('doc_type')
            .eq('id', n.related_id)
            .maybeSingle();
          if (data?.doc_type === 'minutes') return { tab: 'logs-minutes' };
        }
        return { tab: 'logs-records' };
      }

      case 'document_deleted': {
        if (n.related_id) {
          const { data } = await supabase
            .from('corporate_documents')
            .select('doc_type, deleted_at')
            .eq('id', n.related_id)
            .maybeSingle();
          // Only an Admin or the uploader can still see an archived row; for
          // anyone else (or after a permanent delete) this falls through to
          // the Records list.
          if (data) {
            return {
              tab: data.doc_type === 'minutes' ? 'logs-minutes' : 'logs-records',
              openArchive: !!data.deleted_at,
            };
          }
        }
        return { tab: 'logs-records' };
      }

      case 'ledger_updated': {
        if (n.message.startsWith('An investment ')) return { tab: 'trans-portfolio' };
        if (n.related_id) {
          const { data } = await supabase
            .from('company_ledgers')
            .select('entry_type')
            .eq('id', n.related_id)
            .maybeSingle();
          if (data?.entry_type === 'liabilities') return { tab: 'assets-liabilities' };
          // A removed entry can no longer be looked up, but its message says which it was.
          if (!data && n.message.startsWith('A liability ')) return { tab: 'assets-liabilities' };
        }
        return { tab: 'assets-capital' };
      }

      case 'member_removed':
      case 'staff_two_factor':
      case 'member_applied':
      case 'email_change_waiting':
        return { tab: 'users' };

      case 'email_change_declined':
        return { tab: 'settings-profile' };

      case 'backup_failed':
      case 'backup_late':
        return { tab: 'backups' };

      case 'test':
        return { tab: 'settings-notification' };

      default:
        return { tab: 'dashboard' };
    }
  } catch (err) {
    console.error('Notification routing lookup failed:', err);
    return { tab: n.category === 'new_message' ? 'messages' : 'dashboard' };
  }
}
