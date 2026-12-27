import StarterKit from '@tiptap/starter-kit';
import Paragraph from '@tiptap/extension-paragraph';
import Heading from '@tiptap/extension-heading';
import Strike from '@tiptap/extension-strike';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { Placeholder } from '@tiptap/extensions';
import { getHTMLFromFragment } from '@tiptap/core';
import { Fragment } from '@tiptap/pm/model';
import { defaultMarkdownSerializer } from 'prosemirror-markdown';
import { Markdown } from 'tiptap-markdown';

/**
 * Articles are stored as Markdown, which has no way to express some things the
 * toolbar offers. The overrides below decide how those are written so that
 * what was typed is what comes back on the next edit and on the public page.
 */

const isAligned = (node) => Boolean(node.attrs.textAlign) && node.attrs.textAlign !== 'left';

/** Markdown has no alignment, so an aligned block is written as one line of HTML. */
function writeAsHtml(state, node) {
  state.write(getHTMLFromFragment(Fragment.from(node), node.type.schema));
  state.closeBlock(node);
}

/**
 * Leading spaces typed at the start of a paragraph would turn it into a
 * Markdown code block, so they are dropped here. Doing it per paragraph (not
 * on every line of the output) leaves nested lists and code blocks intact.
 */
function withoutLeadingSpace(node) {
  const first = node.firstChild;
  if (!first?.isText || !/^[ \t]/.test(first.text)) return node;
  const text = first.text.replace(/^[ \t]+/, '');
  const rest = node.content.cut(first.nodeSize);
  if (!text) return withoutLeadingSpace(node.copy(rest));
  return node.copy(Fragment.from(node.type.schema.text(text, first.marks)).append(rest));
}

const markdownStorage = (serialize) => ({
  addStorage() {
    return { ...this.parent?.(), markdown: { serialize, parse: {} } };
  },
});

const ArticleParagraph = Paragraph.extend(markdownStorage((state, node, parent, index) => {
  if (isAligned(node) && node.childCount) return writeAsHtml(state, node);
  return defaultMarkdownSerializer.nodes.paragraph(state, withoutLeadingSpace(node), parent, index);
}));

const ArticleHeading = Heading.extend(markdownStorage((state, node, parent, index) => {
  if (isAligned(node) && node.childCount) return writeAsHtml(state, node);
  return defaultMarkdownSerializer.nodes.heading(state, node, parent, index);
}));

const ArticleImage = Image.extend(markdownStorage((state, node, parent, index) => {
  defaultMarkdownSerializer.nodes.image(state, node, parent, index);
  state.closeBlock(node);
}));

// The public page reads plain Markdown, which doesn't include ~~strike~~.
const ArticleStrike = Strike.extend(markdownStorage({ open: '<s>', close: '</s>' }));

export function articleExtensions() {
  return [
    // StarterKit already brings underline and links.
    StarterKit.configure({
      paragraph: false,
      heading: false,
      strike: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        HTMLAttributes: { target: null, rel: null },
      },
    }),
    ArticleParagraph,
    ArticleHeading.configure({ levels: [1, 2, 3] }),
    ArticleStrike,
    ArticleImage,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Placeholder.configure({ placeholder: 'Start writing your article here…' }),
    Markdown,
  ];
}

export const getMarkdown = (editor) => editor.storage.markdown.getMarkdown();
