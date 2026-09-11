/**
 * Cleans up a Markdown string right before it's saved. Shared by every
 * Tiptap-backed editor in the dashboard (the article body, and the About
 * page's story text) since both are exposed to the same underlying risk.
 *
 * Fixes two real bugs found in production:
 *
 * 1. Manually-typed leading spaces/tabs at the start of a paragraph get
 *    misread by CommonMark as an indented code block — that's what was
 *    rendering as a black, monospace, horizontally-scrolling box on
 *    published content. None of these editors have a nested-list feature
 *    (no indent/outdent controls exist anywhere), so there's no legitimate
 *    reason for a line to start with whitespace — stripping it
 *    unconditionally is safe given the actual feature set. (If nested
 *    lists are ever added later, this blanket strip would need to get
 *    smarter.)
 *
 * 2. CommonMark requires a blank line between ordinary text and a list or
 *    heading that follows it — without one, the parser treats the first
 *    list item as a "lazy continuation" of the previous paragraph instead
 *    of recognizing a new list has started. Fixed by inserting one
 *    automatically wherever it's missing.
 */
export function sanitizeMarkdown(md) {
  if (!md) return md;

  const listMarker = /^\s*([-*+]|\d+\.)\s+/;
  const headingMarker = /^\s*#{1,6}\s+/;

  const lines = md.split('\n');
  const cleaned = [];
  let prevWasBlank = true;
  let prevWasListItem = false;

  for (const raw of lines) {
    const line = raw.replace(/^[ \t]+/, '');
    const isBlank = line.trim() === '';
    const isListItem = listMarker.test(line);
    const isHeading = headingMarker.test(line);

    if (!isBlank && !prevWasBlank) {
      const enteringList = isListItem && !prevWasListItem;
      const leavingList = prevWasListItem && !isListItem;
      if (enteringList || isHeading || leavingList) {
        cleaned.push('');
      }
    }

    cleaned.push(line);
    prevWasBlank = isBlank;
    prevWasListItem = isListItem;
  }

  return cleaned.join('\n');
}
