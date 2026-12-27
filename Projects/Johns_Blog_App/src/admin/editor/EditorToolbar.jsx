import { useEffect, useRef, useState } from 'react';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Heading1, Heading2, Heading3, ImagePlus, Italic,
  Link as LinkIcon, List, ListOrdered, Minus, Quote, Redo2, Strikethrough, Trash2, Underline, Undo2, Unlink,
} from 'lucide-react';

function ToolButton({ icon: Icon, label, active = false, disabled = false, onClick }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()} // keep the text selection while clicking
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`shrink-0 w-9 h-9 flex items-center justify-center rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-black disabled:opacity-30 disabled:pointer-events-none ${
        active ? 'bg-[#EAF528] text-black' : 'text-slate-700 hover:bg-gray-100 hover:text-black'
      }`}
    >
      <Icon size={18} strokeWidth={2.25} aria-hidden="true" />
    </button>
  );
}

const Divider = () => <span className="shrink-0 w-px h-5 bg-black/15 mx-1" aria-hidden="true" />;

/** Which buttons are lit. Subscribing here keeps typing from re-rendering the whole page. */
function useFormatting(editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      link: e.isActive('link'),
      center: e.isActive({ textAlign: 'center' }),
      right: e.isActive({ textAlign: 'right' }),
      justify: e.isActive({ textAlign: 'justify' }),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
}

function withProtocol(url) {
  const text = url.trim();
  if (!text || /^(https?:|mailto:|tel:|\/|#)/i.test(text)) return text;
  return /^[^\s@/]+@[^\s@/]+$/.test(text) ? `mailto:${text}` : `https://${text}`;
}

function LinkForm({ editor, onClose }) {
  const [url, setUrl] = useState(() => editor.getAttributes('link').href || '');
  const inputRef = useRef(null);
  const hasLink = editor.isActive('link');

  useEffect(() => { inputRef.current?.focus(); }, []);

  const apply = () => {
    const href = withProtocol(url);
    const chain = editor.chain().focus().extendMarkRange('link');
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !hasLink) {
      chain.insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href } }] }).run();
    } else chain.setLink({ href }).run();
    onClose();
  };

  return (
    <div className="flex items-center gap-2 px-2 py-2 border-t border-black/10">
      <input
        ref={inputRef}
        type="text"
        inputMode="url"
        aria-label="Link address"
        placeholder="Paste or type a link, e.g. example.com"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); apply(); }
          if (e.key === 'Escape') { e.preventDefault(); onClose(); editor.commands.focus(); }
        }}
        className="min-w-0 grow px-3 py-1.5 text-sm bg-white border-2 border-black rounded-md focus:outline-none focus:ring-2 focus:ring-[#EAF528]"
      />
      <button type="button" onClick={apply} className="px-3 py-1.5 text-sm font-bold bg-black text-[#EAF528] rounded-md">
        Apply
      </button>
      {hasLink && (
        <ToolButton
          icon={Unlink} label="Remove link"
          onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); onClose(); }}
        />
      )}
    </div>
  );
}

export function EditorToolbar({ editor, linkOpen, setLinkOpen, onPickImage }) {
  const on = useFormatting(editor);
  const run = (command) => () => command(editor.chain().focus()).run();
  const align = (value) => run((c) => (value ? c.setTextAlign(value) : c.unsetTextAlign()));

  return (
    <div className="bg-white border-2 border-black rounded-lg shadow-sm">
      <div role="toolbar" aria-label="Formatting" className="flex items-center gap-0.5 p-1.5 overflow-x-auto sm:flex-wrap">
        <ToolButton icon={Undo2} label="Undo (Ctrl+Z)" disabled={!on.canUndo} onClick={run((c) => c.undo())} />
        <ToolButton icon={Redo2} label="Redo (Ctrl+Shift+Z)" disabled={!on.canRedo} onClick={run((c) => c.redo())} />
        <Divider />
        <ToolButton icon={Heading1} label="Heading 1" active={on.h1} onClick={run((c) => c.toggleHeading({ level: 1 }))} />
        <ToolButton icon={Heading2} label="Heading 2" active={on.h2} onClick={run((c) => c.toggleHeading({ level: 2 }))} />
        <ToolButton icon={Heading3} label="Heading 3" active={on.h3} onClick={run((c) => c.toggleHeading({ level: 3 }))} />
        <Divider />
        <ToolButton icon={Bold} label="Bold (Ctrl+B)" active={on.bold} onClick={run((c) => c.toggleBold())} />
        <ToolButton icon={Italic} label="Italic (Ctrl+I)" active={on.italic} onClick={run((c) => c.toggleItalic())} />
        <ToolButton icon={Underline} label="Underline (Ctrl+U)" active={on.underline} onClick={run((c) => c.toggleUnderline())} />
        <ToolButton icon={Strikethrough} label="Strikethrough" active={on.strike} onClick={run((c) => c.toggleStrike())} />
        <Divider />
        <ToolButton icon={List} label="Bulleted list" active={on.bullet} onClick={run((c) => c.toggleBulletList())} />
        <ToolButton icon={ListOrdered} label="Numbered list" active={on.ordered} onClick={run((c) => c.toggleOrderedList())} />
        <ToolButton icon={Quote} label="Quote" active={on.quote} onClick={run((c) => c.toggleBlockquote())} />
        <Divider />
        <ToolButton icon={AlignLeft} label="Align left" active={!on.center && !on.right && !on.justify} onClick={align(null)} />
        <ToolButton icon={AlignCenter} label="Align center" active={on.center} onClick={align('center')} />
        <ToolButton icon={AlignRight} label="Align right" active={on.right} onClick={align('right')} />
        <ToolButton icon={AlignJustify} label="Justify" active={on.justify} onClick={align('justify')} />
        <Divider />
        <ToolButton icon={LinkIcon} label="Link (Ctrl+K)" active={on.link || linkOpen} onClick={() => setLinkOpen(!linkOpen)} />
        <ToolButton icon={ImagePlus} label="Insert image" onClick={onPickImage} />
        <ToolButton icon={Minus} label="Divider line" onClick={run((c) => c.setHorizontalRule())} />
      </div>
      {linkOpen && <LinkForm editor={editor} onClose={() => setLinkOpen(false)} />}
    </div>
  );
}

function ImageTools({ editor }) {
  const alt = useEditorState({ editor, selector: ({ editor: e }) => e.getAttributes('image').alt || '' });
  return (
    <>
      <input
        type="text"
        aria-label="Image description"
        placeholder="Describe this image"
        value={alt}
        onChange={(e) => editor.commands.updateAttributes('image', { alt: e.target.value })}
        className="w-56 px-2 py-1 text-sm bg-white border border-black/20 rounded-md focus:outline-none focus:border-black"
      />
      <ToolButton icon={Trash2} label="Remove image" onClick={() => editor.chain().focus().deleteSelection().run()} />
    </>
  );
}

function TextTools({ editor, onLink }) {
  const on = useFormatting(editor);
  const run = (command) => () => command(editor.chain().focus()).run();
  return (
    <>
      <ToolButton icon={Bold} label="Bold" active={on.bold} onClick={run((c) => c.toggleBold())} />
      <ToolButton icon={Italic} label="Italic" active={on.italic} onClick={run((c) => c.toggleItalic())} />
      <ToolButton icon={Underline} label="Underline" active={on.underline} onClick={run((c) => c.toggleUnderline())} />
      <Divider />
      <ToolButton icon={Heading2} label="Heading 2" active={on.h2} onClick={run((c) => c.toggleHeading({ level: 2 }))} />
      <ToolButton icon={Quote} label="Quote" active={on.quote} onClick={run((c) => c.toggleBlockquote())} />
      <ToolButton icon={LinkIcon} label="Link" active={on.link} onClick={onLink} />
    </>
  );
}

/** Small toolbar that appears next to selected text or a selected image. */
export function SelectionToolbar({ editor, onLink }) {
  const isImage = useEditorState({ editor, selector: ({ editor: e }) => e.isActive('image') });
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: e, state }) => e.isEditable
        && (e.isActive('image') || (!state.selection.empty && state.doc.textBetween(state.selection.from, state.selection.to).trim() !== ''))}
      className="z-20 flex items-center gap-0.5 p-1 bg-white border-2 border-black rounded-lg shadow-lg"
    >
      {isImage ? <ImageTools editor={editor} /> : <TextTools editor={editor} onLink={onLink} />}
    </BubbleMenu>
  );
}
