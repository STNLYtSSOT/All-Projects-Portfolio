// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { articleExtensions, getMarkdown } from '../src/admin/editor/extensions';

const open = (content) => new Editor({ extensions: articleExtensions(), content });
const publicPage = (md) => renderToStaticMarkup(createElement(ReactMarkdown, { rehypePlugins: [rehypeRaw] }, md));

const samples = {
  'plain paragraphs': 'One paragraph.\n\nAnother “quoted” one… with ✍️.',
  'bold underlined label and list': '**<u>Promises Made</u>**\n\n- We promised a food bank.\n- We promised a bursary.\n\nAfter the list.',
  'text that looks like a list': '\\-  John Newman -\n\n\\-  43rd President -',
  'nested lists': '- One\n  - Inside one\n    - Deeper\n- Two\n\n1. First\n   1. Inside first\n2. Second',
  'code block': '```\nif (x) {\n    indented();\n}\n```',
  'headings, quote, divider': '# A\n\n## B\n\n### C\n\n> Quoted\n\n---\n\nEnd',
  'centred text': '<p style="text-align: center;">Centred <strong>bold</strong> and <a href="https://example.com">link</a></p>\n\nNormal',
  'aligned heading': '<h2 style="text-align: right;">Right</h2>\n\nNormal',
  'image between paragraphs': 'Before\n\n![A tree](https://example.com/a.png)\n\nAfter',
  'line break': 'Line one\\\nLine two',
  'strike': 'This is <s>gone</s> now',
};

describe('opening an article and saving it', () => {
  it.each(Object.entries(samples))('keeps %s', (_name, md) => {
    const once = getMarkdown(open(md));
    expect(getMarkdown(open(once))).toBe(once);
    expect(open(once).getHTML()).toBe(open(md).getHTML());
    const squash = (html) => html.replace(/\s+/g, ' ').replace(/> </g, '><');
    expect(squash(publicPage(once))).toBe(squash(publicPage(md)));
  });

  it('shows alignment chosen in the toolbar on the public page', () => {
    const editor = open('Hello **there**');
    editor.commands.setTextAlign('center');
    expect(publicPage(getMarkdown(editor))).toMatch(/<p style="text-align:center">Hello <strong>there<\/strong><\/p>/);
  });

  it('never turns typed leading spaces into a code block', () => {
    const editor = open('');
    editor.commands.setContent({ type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: '      Indented by hand' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '    ' }, { type: 'text', marks: [{ type: 'bold' }], text: '  Bold' }] },
    ] });
    expect(publicPage(getMarkdown(editor))).toBe('<p>Indented by hand</p>\n<p><strong>Bold</strong></p>');
  });

  it('saves an untouched new article as empty, not as placeholder text', () => {
    expect(getMarkdown(open(''))).toBe('');
  });
});
