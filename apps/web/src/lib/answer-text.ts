import { parseInline, type GuideInline } from "@gadaboo/rules";

/**
 * The agent's light formatting (bold, lists, links), as blocks to draw. The inline pieces are the guides' own parser,
 * so HTML only ever shows as text and only web addresses become links. Unlike a guide, a line break stays a line
 * break, and lists can be numbered. Text that is still arriving reads as plain words until its marks are complete.
 */
export type AnswerBlock =
  | { kind: "paragraph"; lines: GuideInline[][] }
  | { kind: "list"; ordered: boolean; start: number; items: GuideInline[][] };

const HEADING = /^#{1,6}\s+(.*)$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
// Up to three digits, so a line that opens with a year stays a sentence.
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/;

export function parseAnswer(source: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  let gap = true;
  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    const last = blocks.at(-1);
    const number = NUMBER.exec(raw);
    const bullet = number ? null : BULLET.exec(raw);
    if (number || bullet) {
      const item = parseInline((number ? number[2]! : bullet![1]!).trim());
      if (last?.kind === "list" && last.ordered === Boolean(number)) last.items.push(item);
      else blocks.push({ kind: "list", ordered: Boolean(number), start: number ? Number(number[1]) : 1, items: [item] });
    } else {
      const heading = HEADING.exec(line);
      const inline = heading ? [{ kind: "strong" as const, children: parseInline(heading[1]!) }] : parseInline(line);
      // An indented line goes on with the item above it.
      if (last?.kind === "list" && !gap && /^\s/.test(raw)) last.items.at(-1)!.push({ kind: "text", text: " " }, ...inline);
      else if (last?.kind === "paragraph" && !gap && !heading) last.lines.push(inline);
      else blocks.push({ kind: "paragraph", lines: [inline] });
    }
    gap = false;
  }
  return blocks;
}

const words = (pieces: GuideInline[]): string =>
  pieces.map((p) => (p.kind === "strong" || p.kind === "em" ? words(p.children) : p.kind === "link" ? (p.text === p.href ? p.href : `${p.text} (${p.href})`) : p.kind === "mention" ? p.label : p.text)).join("");

/** An answer as plain words, for the clipboard: no marks, lists with a dash or their number. */
export function answerPlain(source: string): string {
  return parseAnswer(source)
    .map((b, i, all) => {
      const text = b.kind === "paragraph" ? b.lines.map(words).join("\n") : b.items.map((item, n) => `${b.ordered ? `${b.start + n}.` : "-"} ${words(item)}`).join("\n");
      return i === 0 ? text : `${b.kind === "list" && all[i - 1]!.kind === "paragraph" ? "\n" : "\n\n"}${text}`;
    })
    .join("");
}
