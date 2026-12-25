import { describe, expect, it } from "vitest";
import { addFiles, fileSize, type DraftFile } from "./agent-files";

const MB = 1024 * 1024;
const file = (name: string, type: string, size = 1000) => {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const as = async (files: Iterable<File>) => [...files];
const names = (files: DraftFile[]) => files.map((f) => [f.file.name, f.kind]);

describe("files for a message to the agent", () => {
  it("takes photos and PDFs, and says no to anything else", async () => {
    const { files, problem } = await addFiles([], [file("a.jpg", "image/jpeg"), file("notes.txt", "text/plain"), file("t.pdf", "application/pdf")], as);
    expect(names(files)).toEqual([["a.jpg", "image"], ["t.pdf", "pdf"]]);
    expect(problem).toBe("Only photos and PDFs can be added.");
  });

  it("knows an iPhone photo by its name when the browser gives no type", async () => {
    expect(names((await addFiles([], [file("IMG_1.HEIC", "")], as)).files)).toEqual([["IMG_1.HEIC", "image"]]);
  });

  it("stops at three files, counting the ones already there", async () => {
    const first = await addFiles([], [file("1.pdf", "application/pdf"), file("2.pdf", "application/pdf")], as);
    expect(first.problem).toBeNull();
    const second = await addFiles(first.files, [file("3.pdf", "application/pdf"), file("4.pdf", "application/pdf")], as);
    expect(names(second.files).map(([n]) => n)).toEqual(["1.pdf", "2.pdf", "3.pdf"]);
    expect(second.problem).toBe("You can add up to 3 files per message.");
  });

  it("turns away a file over 10 MB, and files over 15 MB together", async () => {
    expect(await addFiles([], [file("big.pdf", "application/pdf", 11 * MB)], as)).toEqual({ files: [], problem: "big.pdf is over 10 MB." });
    const both = await addFiles([], [file("a.pdf", "application/pdf", 9 * MB), file("b.pdf", "application/pdf", 9 * MB)], as);
    expect(names(both.files)).toEqual([["a.pdf", "pdf"]]);
    expect(both.problem).toBe("Files can be up to 15 MB together.");
  });

  it("measures a photo after it is made smaller", async () => {
    const small = async () => [file("huge.jpg", "image/jpeg", MB)];
    expect((await addFiles([], [file("huge.png", "image/png", 30 * MB)], small)).problem).toBeNull();
  });

  it("says a size the way people read it", () => {
    expect([fileSize(300), fileSize(48 * 1024), fileSize(2.25 * MB)]).toEqual(["1 KB", "48 KB", "2.3 MB"]);
  });
});
