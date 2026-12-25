import { describe, expect, it } from "vitest";
import { answerPlain, parseAnswer } from "./answer-text";

const text = (s: string) => [{ kind: "text", text: s }];

describe("an answer's text", () => {
  it("keeps paragraphs and the line breaks inside them", () => {
    expect(parseAnswer("Two hotels.\nOne flight.\n\nAll in May.")).toEqual([
      { kind: "paragraph", lines: [text("Two hotels."), text("One flight.")] },
      { kind: "paragraph", lines: [text("All in May.")] },
    ]);
  });

  it("reads bold, bullets, numbers and links", () => {
    expect(parseAnswer("**Four hotels** are open:\n- Busan\n- [Seoul](https://example.com/seoul)\n\nThen:\n1. Book\n2. Pay")).toEqual([
      { kind: "paragraph", lines: [[{ kind: "strong", children: text("Four hotels") }, { kind: "text", text: " are open:" }]] },
      { kind: "list", ordered: false, start: 1, items: [text("Busan"), [{ kind: "link", href: "https://example.com/seoul", text: "Seoul" }]] },
      { kind: "paragraph", lines: [text("Then:")] },
      { kind: "list", ordered: true, start: 1, items: [text("Book"), text("Pay")] },
    ]);
  });

  it("keeps one list when its items are a blank line apart, and goes on counting after a nested one", () => {
    expect(parseAnswer("1. One\n\n2. Two")).toEqual([{ kind: "list", ordered: true, start: 1, items: [text("One"), text("Two")] }]);
    expect(parseAnswer("1. One\n   - a\n2. Two").map((b) => b.kind === "list" && [b.ordered, b.start])).toEqual([[true, 1], [false, 1], [true, 2]]);
  });

  it("shows HTML, a script link and bold that is still arriving as words", () => {
    expect(parseAnswer('<img src=x onerror="alert(1)">')).toEqual([{ kind: "paragraph", lines: [text('<img src=x onerror="alert(1)">')] }]);
    expect(parseAnswer("[tap](javascript:alert)")).toEqual([{ kind: "paragraph", lines: [text("tap")] }]);
    expect(parseAnswer("The **Shinka")).toEqual([{ kind: "paragraph", lines: [text("The **Shinka")] }]);
    expect(parseAnswer("")).toEqual([]);
  });

  it("copies as plain words", () => {
    expect(answerPlain("**Two** left:\n- Busan\n- [Seoul](https://example.com/s)\n\nDone.")).toBe("Two left:\n- Busan\n- Seoul (https://example.com/s)\n\nDone.");
  });

  it("shows a heading as a bold line, and a year at the start of a line as text", () => {
    expect(parseAnswer("## Day one")).toEqual([{ kind: "paragraph", lines: [[{ kind: "strong", children: text("Day one") }]] }]);
    expect(parseAnswer("2027. A good year")).toEqual([{ kind: "paragraph", lines: [text("2027. A good year")] }]);
  });
});
