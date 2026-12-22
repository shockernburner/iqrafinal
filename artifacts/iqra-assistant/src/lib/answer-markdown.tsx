import type { Components } from "react-markdown";

// Each paragraph, list item and quote takes its direction from its own text,
// so Qur'an and Hadith Arabic reads right to left inside a left-to-right answer.
export const RTL_AWARE: Components = {
  p: ({ node: _node, ...props }) => <p dir="auto" {...props} />,
  li: ({ node: _node, ...props }) => <li dir="auto" {...props} />,
  blockquote: ({ node: _node, ...props }) => <blockquote dir="auto" {...props} />,
};

// The Qur'an text writes the open tanween as U+065E, which the Amiri Quran font
// has no glyph for, so phones drew a box with an X. U+08F1 is the same mark and the font has it.
export const forArabicFont = (text: string) => text.replaceAll("\u065E", "\u08F1");
