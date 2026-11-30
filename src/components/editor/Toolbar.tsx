"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { HEADING_LEVELS } from "@/lib/editor/extensions";

type BlockStyle = "paragraph" | `heading-${(typeof HEADING_LEVELS)[number]}`;

const BLOCK_STYLES: { value: BlockStyle; label: string }[] = [
  { value: "paragraph", label: "Normal text" },
  ...HEADING_LEVELS.map((level) => ({
    value: `heading-${level}` as const,
    label: `Heading ${level}`,
  })),
];

function ToolbarButton({
  icon: Icon,
  label,
  shortcut,
  active,
  disabled = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  /** Set for toggles (bold, lists…); leave undefined for one-shot actions. */
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      // Keep the text selection in the editor when the button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`grid size-10 shrink-0 place-items-center rounded-lg transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? "bg-accent-soft text-accent-strong" : "text-ink hover:bg-sunken"
      }`}
    >
      <Icon className="size-[18px]" aria-hidden />
    </button>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />;
}

export function Toolbar({ editor }: { editor: Editor }) {
  // Re-render only when something the toolbar shows actually changes.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const headingLevel = HEADING_LEVELS.find((level) =>
        current.isActive("heading", { level }),
      );
      return {
        blockStyle: (headingLevel ? `heading-${headingLevel}` : "paragraph") as BlockStyle,
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
      };
    },
  });

  function setBlockStyle(value: BlockStyle) {
    const chain = editor.chain().focus();
    if (value === "paragraph") {
      chain.setParagraph().run();
    } else {
      const level = Number(value.slice("heading-".length)) as (typeof HEADING_LEVELS)[number];
      chain.setHeading({ level }).run();
    }
  }

  const mod = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
    ? "⌘"
    : "Ctrl+";

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex items-center gap-0.5 overflow-x-auto px-2 py-1.5"
    >
      <ToolbarButton
        icon={Undo2}
        label="Undo"
        shortcut={`${mod}Z`}
        disabled={!state.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      />
      <ToolbarButton
        icon={Redo2}
        label="Redo"
        shortcut={`${mod}Shift+Z`}
        disabled={!state.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      />
      <Divider />
      <label className="sr-only" htmlFor="block-style">
        Text style
      </label>
      <select
        id="block-style"
        value={state.blockStyle}
        onChange={(event) => setBlockStyle(event.target.value as BlockStyle)}
        className="h-10 shrink-0 rounded-lg border border-line bg-surface px-2 text-sm hover:bg-sunken"
      >
        {BLOCK_STYLES.map((style) => (
          <option key={style.value} value={style.value}>
            {style.label}
          </option>
        ))}
      </select>
      <Divider />
      <ToolbarButton
        icon={Bold}
        label="Bold"
        shortcut={`${mod}B`}
        active={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <ToolbarButton
        icon={Italic}
        label="Italic"
        shortcut={`${mod}I`}
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <ToolbarButton
        icon={Underline}
        label="Underline"
        shortcut={`${mod}U`}
        active={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      />
      <Divider />
      <ToolbarButton
        icon={List}
        label="Bulleted list"
        shortcut={`${mod}Shift+8`}
        active={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <ToolbarButton
        icon={ListOrdered}
        label="Numbered list"
        shortcut={`${mod}Shift+7`}
        active={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />
    </div>
  );
}
