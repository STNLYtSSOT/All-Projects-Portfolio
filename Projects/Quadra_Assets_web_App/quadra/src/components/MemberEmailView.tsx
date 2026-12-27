import { useEffect, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import { readInvokeError } from '../lib/functionError';
import { MAX_BUTTON_LABEL, MAX_MESSAGE, MAX_RECIPIENTS, MAX_SUBJECT, SITE_URL, renderMemberEmail, validateMemberEmail } from '../lib/memberEmail';
import logoDataUrl from '../assets/email-logo.png?inline';
import Icon from './Icon';
import Toast from './Toast';
import { useToast } from './useToast';

interface Member {
  id: string;
  full_name: string | null;
  email: string | null;
  permission_tier: string | null;
  operational_status: string | null;
  avatar_initials: string | null;
  avatar_url: string | null;
}

interface Draft { subject: string; message: string; buttonLabel: string; buttonUrl: string }

interface SentEmail {
  id: string;
  actor_name: string | null;
  target_description: string | null;
  details: { message?: string; button_label?: string; recipients?: string[] } | null;
  created_at: string;
}

const EMPTY_DRAFT: Draft = { subject: '', message: '', buttonLabel: '', buttonUrl: '' };
const DRAFT_KEY = 'quadra_member_email_draft';
const SENT_LIMIT = 50;

// The draft survives a look at another page, and goes when the tab is closed.
function loadDraft(): Draft {
  try {
    return { ...EMPTY_DRAFT, ...JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') };
  } catch {
    return EMPTY_DRAFT;
  }
}

const inputStyle = 'w-full px-4 py-2.5 rounded-xl text-sm border bg-raised border-line text-ink placeholder-slate-500 focus:outline-hidden focus:border-indigo-500 transition-colors';
const labelStyle = 'block text-sm font-semibold text-ink mb-1.5';
const quietButton = 'px-4 py-2.5 rounded-xl border border-line text-ink hover:bg-raised text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const mainButton = 'px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

const plural = (count: number) => `${count} member${count === 1 ? '' : 's'}`;
const displayName = (member: Member) => member.full_name || member.email || 'Member';

export default function MemberEmailView({ isDarkMode }: { isDarkMode: boolean }) {
  const [section, setSection] = useState<'compose' | 'sent'>('compose');
  const [members, setMembers] = useState<Member[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [membersState, setMembersState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');

  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [showButtonFields, setShowButtonFields] = useState(() => Boolean(draft.buttonLabel || draft.buttonUrl));
  const [formError, setFormError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [sending, setSending] = useState<'test' | 'members' | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  // Trying the same message again reuses its id, so nobody is emailed twice.
  const lastAttempt = useRef<{ content: string; id: string } | null>(null);

  const [sentEmails, setSentEmails] = useState<SentEmail[]>([]);
  const [sentState, setSentState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [openSentId, setOpenSentId] = useState<string | null>(null);

  const { showToast, toastMessage, triggerToast } = useToast();

  useEffect(() => {
    const loadMembers = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, email, permission_tier, operational_status, avatar_initials, avatar_url')
          .order('full_name', { ascending: true });
        if (error) throw error;
        setCurrentUserId(user?.id ?? null);
        setMembers(data ?? []);
        setMembersState('ready');
      } catch (err) {
        console.error('Loading members to email failed:', err);
        setMembersState('failed');
      }
    };
    loadMembers();
  }, []);

  useEffect(() => {
    if (section !== 'sent') return;
    const loadSent = async () => {
      try {
        const { data, error } = await supabase
          .from('audit_log')
          .select('id, actor_name, target_description, details, created_at')
          .eq('action', 'member_email_sent')
          .order('created_at', { ascending: false })
          .limit(SENT_LIMIT);
        if (error) throw error;
        setSentEmails((data ?? []) as SentEmail[]);
        setSentState('ready');
      } catch (err) {
        console.error('Loading sent emails failed:', err);
        setSentState('failed');
      }
    };
    loadSent();
  }, [section]);

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  const updateDraft = (changes: Partial<Draft>) => {
    setDraft(current => ({ ...current, ...changes }));
    setFormError(null);
  };

  const activeIds = members.filter(member => member.operational_status === 'Active').map(member => member.id);
  const allActiveSelected = activeIds.length > 0 && activeIds.every(id => selected.has(id));
  const recipients = members.filter(member => selected.has(member.id));
  const sender = members.find(member => member.id === currentUserId);
  const term = search.trim().toLowerCase();
  const visibleMembers = members.filter(member => `${member.full_name ?? ''} ${member.email ?? ''}`.toLowerCase().includes(term));

  const toggleMember = (id: string) => {
    setFormError(null);
    setSelected(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const toggleAllActive = () => {
    setFormError(null);
    setSelected(allActiveSelected ? new Set() : new Set([...selected, ...activeIds]));
  };

  const previewName = (recipients[0] ?? sender)?.full_name;
  const previewSender = sender?.full_name;
  const previewHtml = renderMemberEmail({
    ...draft,
    subject: draft.subject.trim() || 'Your subject appears here',
    message: draft.message.trim() || 'Your message appears here as you write it.',
    recipientName: previewName,
    senderName: previewSender || 'The Quadra Assets team',
  // The preview frame is sandboxed, so it carries its own copy of the logo
  // instead of requesting it. src/assets/email-logo.png is the same picture
  // as public/email-logo.png, which the sent email links to.
  }).replace(`${SITE_URL}/email-logo.png`, logoDataUrl);

  /** Makes the selected text bold, or turns the selected lines into a list. */
  const formatSelection = (style: 'bold' | 'list') => {
    const field = messageRef.current;
    if (!field) return;
    const { value, selectionStart, selectionEnd } = field;
    if (style === 'bold') {
      const text = value.slice(selectionStart, selectionEnd).trim() || 'bold text';
      applyEdit(selectionStart, selectionEnd, `**${text}**`, selectionStart + 2, selectionStart + 2 + text.length);
      return;
    }
    const start = selectionStart === 0 ? 0 : value.lastIndexOf('\n', selectionStart - 1) + 1;
    const list = value.slice(start, selectionEnd).split('\n').map(line => (/^\s*[-•]\s/.test(line) ? line : `- ${line}`)).join('\n');
    applyEdit(start, selectionEnd, list, start + list.length, start + list.length);
  };

  const applyEdit = (from: number, to: number, replacement: string, caretStart: number, caretEnd: number) => {
    updateDraft({ message: draft.message.slice(0, from) + replacement + draft.message.slice(to) });
    requestAnimationFrame(() => {
      messageRef.current?.focus();
      messageRef.current?.setSelectionRange(caretStart, caretEnd);
    });
  };

  const send = async (test: boolean) => {
    const recipientIds = test ? [] : recipients.map(member => member.id);
    const content = JSON.stringify({ test, recipientIds, ...draft });
    if (lastAttempt.current?.content !== content) lastAttempt.current = { content, id: crypto.randomUUID() };

    try {
      setSending(test ? 'test' : 'members');
      setFormError(null);
      const { data, error } = await supabase.functions.invoke('send-member-email', {
        body: { ...draft, test, recipientIds, sendId: lastAttempt.current.id },
      });
      if (error) throw new Error(await readInvokeError(error));
      if (!data?.success) throw new Error(data?.error || 'The message could not be sent.');

      lastAttempt.current = null;
      if (test) {
        triggerToast('Test sent to your own email address.', 4000);
        return;
      }
      triggerToast(
        data.recorded === false
          ? `Sent to ${plural(data.sent)}, but it could not be added to the Sent list.`
          : `Sent to ${plural(data.sent)}.`,
        5000,
      );
      setDraft(EMPTY_DRAFT);
      setShowButtonFields(false);
      setSelected(new Set());
    } catch (err) {
      console.error('Emailing members failed:', err);
      setFormError(err instanceof Error ? err.message : 'The message could not be sent.');
    } finally {
      setSending(null);
      setShowConfirm(false);
    }
  };

  const checkThen = (next: () => void, needsRecipients: boolean) => {
    const problem = needsRecipients && recipients.length === 0
      ? 'Choose at least one member.'
      : needsRecipients && recipients.length > MAX_RECIPIENTS
        ? `Choose up to ${MAX_RECIPIENTS} members at a time.`
        : validateMemberEmail(draft);
    setFormError(problem);
    if (!problem) next();
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-ink">Email members</h2>
        <p className="text-sm text-soft mt-1">Write once, and each member gets their own copy in the Quadra design.</p>
      </div>

      <div className="inline-flex p-1 rounded-xl border bg-raised border-line">
        {([['compose', 'Write'], ['sent', 'Sent']] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            aria-pressed={section === key}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${section === key ? 'bg-indigo-600 text-white' : 'text-soft hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'compose' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          <form
            className="min-w-0 p-4 sm:p-6 rounded-2xl border bg-surface border-line space-y-6"
            onSubmit={(e) => { e.preventDefault(); checkThen(() => setShowConfirm(true), true); }}
          >
            <fieldset className="min-w-0">
              <legend className={labelStyle}>To</legend>
              <div className="rounded-xl border border-line overflow-hidden">
                <div className="flex items-center gap-3 px-3 py-2 border-b border-line bg-raised">
                  <input
                    type="search"
                    aria-label="Search members"
                    placeholder="Search members"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder-slate-500 py-1 focus:outline-hidden"
                  />
                  <button type="button" onClick={toggleAllActive} disabled={activeIds.length === 0} className="shrink-0 text-xs font-semibold text-indigo-400 hover:underline cursor-pointer disabled:opacity-50">
                    {allActiveSelected ? 'Clear all' : 'Select all active'}
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-line">
                  {membersState === 'loading' && <p className="px-3 py-6 text-center text-xs text-soft">Loading members...</p>}
                  {membersState === 'failed' && <p className="px-3 py-6 text-center text-xs text-rose-400">Members could not be loaded. Reload the page to try again.</p>}
                  {membersState === 'ready' && visibleMembers.length === 0 && <p className="px-3 py-6 text-center text-xs text-soft">No members found.</p>}
                  {visibleMembers.map(member => (
                    <label key={member.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-raised transition-colors cursor-pointer">
                      <input type="checkbox" checked={selected.has(member.id)} onChange={() => toggleMember(member.id)} className="w-4 h-4 shrink-0 accent-indigo-600 cursor-pointer" />
                      <span className="w-8 h-8 rounded-full bg-linear-to-tr from-sky-400 to-indigo-500 grid place-items-center text-xs font-bold text-white shrink-0 overflow-hidden" aria-hidden="true">
                        {member.avatar_url ? <img src={member.avatar_url} alt="" className="w-full h-full object-cover" /> : member.avatar_initials || '?'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink truncate">{displayName(member)}{member.id === currentUserId && ' (you)'}</span>
                        <span className="block text-xs text-soft truncate">{member.email || 'No email on profile'}</span>
                      </span>
                      {member.operational_status !== 'Active' && <span className="shrink-0 text-2xs font-semibold text-amber-500">{member.operational_status || 'Pending'}</span>}
                    </label>
                  ))}
                </div>
              </div>
              <p className="mt-1.5 text-xs text-soft">{recipients.length === 0 ? 'Nobody chosen yet.' : `${plural(recipients.length)} chosen. They will not see who else got it.`}</p>
            </fieldset>

            <div>
              <label htmlFor="member-email-subject" className={labelStyle}>Subject</label>
              <input id="member-email-subject" type="text" maxLength={MAX_SUBJECT} value={draft.subject} onChange={(e) => updateDraft({ subject: e.target.value })} placeholder="e.g. Our first meeting of the new year" className={inputStyle} />
            </div>

            <div>
              <div className="flex items-end justify-between gap-3 mb-1.5">
                <label htmlFor="member-email-message" className="text-sm font-semibold text-ink">Message</label>
                <div className="flex gap-1">
                  <button type="button" onClick={() => formatSelection('bold')} className="px-2.5 py-1 rounded-lg text-xs font-bold text-soft hover:bg-raised hover:text-ink transition-colors cursor-pointer">Bold</button>
                  <button type="button" onClick={() => formatSelection('list')} className="px-2.5 py-1 rounded-lg text-xs font-semibold text-soft hover:bg-raised hover:text-ink transition-colors cursor-pointer">List</button>
                </div>
              </div>
              <textarea id="member-email-message" ref={messageRef} rows={10} maxLength={MAX_MESSAGE} value={draft.message} onChange={(e) => updateDraft({ message: e.target.value })} placeholder="Write your message" className={`${inputStyle} resize-y leading-relaxed`} />
              <p className="mt-1.5 text-xs text-soft">The greeting with each member's first name and your name at the end are added for you.</p>
            </div>

            {showButtonFields ? (
              <div>
                <div className="flex items-center justify-between gap-3 mb-1.5">
                  <span className="text-sm font-semibold text-ink">Button</span>
                  <button type="button" onClick={() => { setShowButtonFields(false); updateDraft({ buttonLabel: '', buttonUrl: '' }); }} className="text-xs font-semibold text-soft hover:text-ink cursor-pointer">Remove</button>
                </div>
                <div className="grid sm:grid-cols-[2fr_3fr] gap-3">
                  <input type="text" aria-label="Button text" maxLength={MAX_BUTTON_LABEL} value={draft.buttonLabel} onChange={(e) => updateDraft({ buttonLabel: e.target.value })} placeholder="Button text" className={inputStyle} />
                  <input type="url" aria-label="Button link" value={draft.buttonUrl} onChange={(e) => updateDraft({ buttonUrl: e.target.value })} placeholder="https://" className={inputStyle} />
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setShowButtonFields(true)} className="text-sm font-semibold text-indigo-400 hover:underline cursor-pointer">Add a button with a link</button>
            )}

            {formError && <p role="alert" className="text-sm text-rose-400">{formError}</p>}

            <div className="flex flex-col sm:flex-row sm:justify-end gap-3 pt-5 border-t border-line">
              <button type="button" disabled={sending !== null} onClick={() => checkThen(() => send(true), false)} className={quietButton}>
                {sending === 'test' ? 'Sending test...' : 'Send a test to me'}
              </button>
              <button type="submit" disabled={sending !== null} className={mainButton}>
                {recipients.length === 0 ? 'Send' : `Send to ${plural(recipients.length)}`}
              </button>
            </div>
          </form>

          <section aria-label="Preview" className="min-w-0 xl:sticky xl:top-24 rounded-2xl border bg-surface border-line overflow-hidden">
            <div className="px-4 sm:px-6 py-3 border-b border-line">
              <p className="text-xs text-soft">Quadra Assets &lt;admin@quadraassets.work&gt;</p>
              <p className="text-sm font-semibold text-ink truncate">{draft.subject.trim() || 'Your subject appears here'}</p>
            </div>
            <iframe title="Email preview" sandbox="" srcDoc={previewHtml} className="block w-full h-[min(44rem,75vh)]" />
          </section>
        </div>
      )}

      {section === 'sent' && (
        <div className="rounded-2xl border bg-surface border-line divide-y divide-line overflow-hidden">
          {sentState === 'loading' && <p className="py-10 text-center text-sm text-soft">Loading sent emails...</p>}
          {sentState === 'failed' && <p className="py-10 text-center text-sm text-rose-400">Sent emails could not be loaded. Reload the page to try again.</p>}
          {sentState === 'ready' && sentEmails.length === 0 && <p className="py-10 text-center text-sm text-soft">Emails you send to members will be listed here.</p>}
          {sentEmails.map(email => {
            const names = email.details?.recipients ?? [];
            const isOpen = openSentId === email.id;
            return (
              <div key={email.id}>
                <button type="button" onClick={() => setOpenSentId(isOpen ? null : email.id)} aria-expanded={isOpen} className="w-full flex items-center gap-4 px-4 sm:px-6 py-4 text-left hover:bg-raised transition-colors cursor-pointer">
                  <Icon name="mail" className="w-5 h-5 text-soft shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink truncate">{email.target_description}</span>
                    <span className="block text-xs text-soft">{plural(names.length)}, sent by {email.actor_name || 'Admin'}</span>
                  </span>
                  <span className="shrink-0 text-xs text-soft">{new Date(email.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </button>
                {isOpen && (
                  <div className="px-4 sm:px-6 pb-5 sm:pl-15 space-y-3 text-sm">
                    <p className="text-soft wrap-break-word">To: {names.join(', ')}</p>
                    <p className="text-ink whitespace-pre-wrap wrap-break-word">{email.details?.message}</p>
                    {email.details?.button_label && <p className="text-soft">Button: {email.details.button_label}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showConfirm && (
        <div className="fixed inset-0 z-60 m-0! overflow-y-auto bg-black/70 backdrop-blur-md">
          <div className="flex min-h-full items-center justify-center p-4" onClick={() => !sending && setShowConfirm(false)}>
            <div role="dialog" aria-modal="true" aria-labelledby="member-email-confirm" className="w-full max-w-md rounded-3xl shadow-2xl bg-surface border border-line text-ink p-6 sm:p-8 animate-fade-in" onClick={(e) => e.stopPropagation()}>
              <h2 id="member-email-confirm" className="text-xl font-extrabold tracking-tight mb-2">Send to {plural(recipients.length)}?</h2>
              <p className="text-sm text-soft mb-4 wrap-break-word">“{draft.subject.trim()}” goes out straight away and cannot be called back.</p>
              <p className="text-sm max-h-40 overflow-y-auto mb-6 wrap-break-word">{recipients.map(displayName).join(', ')}</p>
              <div className="flex gap-3">
                <button type="button" autoFocus onClick={() => setShowConfirm(false)} disabled={sending !== null} className={`flex-1 ${quietButton}`}>Go back</button>
                <button type="button" onClick={() => send(false)} disabled={sending !== null} className={`flex-1 ${mainButton}`}>{sending ? 'Sending...' : 'Send now'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showToast && <Toast message={toastMessage} isDarkMode={isDarkMode} />}
    </div>
  );
}
