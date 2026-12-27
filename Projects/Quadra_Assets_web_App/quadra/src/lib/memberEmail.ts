/**
 * The branded email an admin sends from Administration > Email members.
 *
 * The send-member-email Edge Function uses an identical copy of this file, so
 * the preview in the app is exactly what members receive. If you change this
 * file, deploy the function again with the new copy.
 */

export const SITE_URL = 'https://quadraassetscorp.vercel.app';
export const MAX_SUBJECT = 150;
export const MAX_MESSAGE = 10000;
export const MAX_BUTTON_LABEL = 40;
export const MAX_RECIPIENTS = 100;

export interface MemberEmail {
  subject: string;
  message: string;
  buttonLabel?: string;
  buttonUrl?: string;
  /** Used in "Hello Ama,". Blank gives a plain "Hello,". */
  recipientName?: string | null;
  senderName: string;
  /** Where the logo is loaded from. The app's preview passes its own address. */
  siteUrl?: string;
}

const FONT = "'Figtree','Segoe UI',Helvetica,Arial,sans-serif";
const DISPLAY = "'Montserrat','Segoe UI',Helvetica,Arial,sans-serif";

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const firstName = (fullName?: string | null) => (fullName ?? '').trim().split(/\s+/)[0] ?? '';

export function isValidButtonUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:' && !/\s/.test(value);
  } catch {
    return false;
  }
}

/** Returns what is wrong with a message, or null when it can be sent. */
export function validateMemberEmail(email: Pick<MemberEmail, 'subject' | 'message' | 'buttonLabel' | 'buttonUrl'>): string | null {
  const subject = email.subject.trim();
  const label = email.buttonLabel?.trim() ?? '';
  const url = email.buttonUrl?.trim() ?? '';
  if (!subject) return 'Add a subject.';
  if (subject.length > MAX_SUBJECT || /[\r\n]/.test(subject)) return `Keep the subject on one line, up to ${MAX_SUBJECT} characters.`;
  if (!email.message.trim()) return 'Write a message.';
  if (email.message.length > MAX_MESSAGE) return `Keep the message under ${MAX_MESSAGE.toLocaleString('en-US')} characters.`;
  if (Boolean(label) !== Boolean(url)) return 'A button needs both its text and its link.';
  if (label.length > MAX_BUTTON_LABEL) return `Keep the button text under ${MAX_BUTTON_LABEL} characters.`;
  if (url && !isValidButtonUrl(url)) return 'The button link must be a full address that starts with https://';
  return null;
}

/** Bold (**text**) and web addresses. Everything else is shown as typed. */
function formatInline(text: string): string {
  return text
    .split(/(https?:\/\/[^\s<>"]+)/g)
    .map((part, index) => {
      if (index % 2 === 0) return escapeHtml(part);
      const url = part.replace(/[.,;:!?)*]+$/, '');
      const href = escapeHtml(url);
      return `<a href="${href}" target="_blank" style="color:#0b62d6;text-decoration:underline;word-break:break-word;">${href}</a>${escapeHtml(part.slice(url.length))}`;
    })
    .join('')
    .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '<strong style="color:#0a1f5c;">$1</strong>');
}

const BULLET = /^\s*[-•]\s+/;

function formatMessage(message: string): string {
  const blocks: { type: 'text' | 'list'; lines: string[] }[] = [];
  let previousBlank = true;
  for (const line of message.replace(/\r\n?/g, '\n').trim().split('\n')) {
    if (!line.trim()) {
      previousBlank = true;
      continue;
    }
    const type = BULLET.test(line) ? 'list' : 'text';
    const last = blocks[blocks.length - 1];
    if (last?.type === type && (type === 'list' || !previousBlank)) last.lines.push(line);
    else blocks.push({ type, lines: [line] });
    previousBlank = false;
  }

  const textStyle = `font-family:${FONT};font-size:16px;line-height:26px;color:#333e57;`;
  return blocks
    .map(({ type, lines }) => {
      if (type === 'text') return `<p style="margin:0 0 18px;${textStyle}">${lines.map(formatInline).join('<br>')}</p>`;
      const rows = lines
        .map(line => `<tr><td width="22" valign="top" style="${textStyle}color:#0b62d6;font-weight:700;">&bull;</td><td valign="top" style="${textStyle}padding-bottom:6px;">${formatInline(line.replace(BULLET, ''))}</td></tr>`)
        .join('');
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;">${rows}</table>`;
    })
    .join('');
}

export function renderMemberEmail(email: MemberEmail): string {
  const siteUrl = escapeHtml(email.siteUrl ?? SITE_URL);
  const subject = escapeHtml(email.subject.trim());
  const name = escapeHtml(firstName(email.recipientName));
  const label = escapeHtml(email.buttonLabel?.trim() ?? '');
  const url = email.buttonUrl?.trim() ?? '';
  const previewText = escapeHtml(email.message.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 120));

  const button = label && isValidButtonUrl(url)
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 28px;"><tr><td bgcolor="#0b62d6" style="border-radius:10px;"><a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${label}</a></td></tr></table>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${subject}</title>
<style>
@media (max-width:620px) {
  .outer { padding:0 !important; }
  .card { border-radius:0 !important; border-left:0 !important; border-right:0 !important; }
  .inner { padding-left:24px !important; padding-right:24px !important; }
  .title { font-size:23px !important; line-height:30px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background-color:#eef1f7;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${previewText}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f7">
<tr><td class="outer" align="center" style="padding:32px 16px 0;">
  <table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid #dce1ea;border-radius:16px;border-collapse:separate;overflow:hidden;">
    <tr><td class="inner" bgcolor="#0a1f5c" style="padding:26px 40px;background-color:#0a1f5c;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="middle" style="padding-right:14px;"><img src="${siteUrl}/email-logo.png" width="48" height="48" alt="" style="display:block;border:0;"></td>
        <td valign="middle" style="font-family:${DISPLAY};font-size:21px;line-height:26px;font-weight:800;color:#ffffff;">Quadra Assets</td>
      </tr></table>
    </td></tr>
    <tr><td height="4" bgcolor="#0b7be6" style="height:4px;font-size:0;line-height:0;background-color:#0b7be6;background-image:linear-gradient(90deg,#0b62d6,#22d3ff 55%,#7b3fd0);">&nbsp;</td></tr>
    <tr><td class="inner" style="padding:40px 40px 36px;text-align:left;">
      <h1 class="title" style="margin:0 0 24px;font-family:${DISPLAY};font-size:27px;line-height:35px;font-weight:800;color:#0a1f5c;word-break:break-word;">${subject}</h1>
      <p style="margin:0 0 18px;font-family:${FONT};font-size:16px;line-height:26px;color:#333e57;">Hello${name ? ` ${name}` : ''},</p>
      ${formatMessage(email.message)}
      ${button}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;"><tr><td style="border-top:1px solid #dce1ea;padding-top:22px;font-family:${FONT};font-size:15px;line-height:23px;color:#55617c;">
        <strong style="color:#0a1f5c;">${escapeHtml(email.senderName)}</strong><br>Quadra Assets Corp
      </td></tr></table>
    </td></tr>
  </table>
</td></tr>
<tr><td align="center" style="padding:24px 24px 40px;font-family:${FONT};font-size:13px;line-height:20px;color:#55617c;">
  <em>Assets acquired, futures secured.</em><br>
  You received this because you are a member of Quadra Assets.<br>
  <a href="${SITE_URL}" target="_blank" style="color:#0b62d6;text-decoration:underline;">Open Quadra Assets</a>
</td></tr>
</table>
</body>
</html>`;
}

/** Plain version for mail apps that do not show designed emails. */
export function renderMemberEmailText(email: MemberEmail): string {
  const name = firstName(email.recipientName);
  const label = email.buttonLabel?.trim();
  return [
    `Hello${name ? ` ${name}` : ''},`,
    email.message.replace(/\r\n?/g, '\n').replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '$1').trim(),
    ...(label ? [`${label}: ${email.buttonUrl?.trim()}`] : []),
    `${email.senderName}\nQuadra Assets Corp`,
  ].join('\n\n');
}
