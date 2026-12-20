import { describe, it, expect } from "vitest";
import { attachmentCredits, readAttachment, AttachmentError } from "../attachments.js";

const MB = 1024 * 1024;

/** A blank PDF with this many pages. */
function blankPdf(pages: number): Buffer {
  const kids = Array.from({ length: pages }, (_, i) => `${3 + i} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>"),
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out);
}

describe("attachment credits by size and pages", () => {
  it.each([
    [1 * MB, 1, 1],
    [2 * MB, 10, 1],
    [2 * MB + 1, 1, 3], // past the size limit
    [100_000, 11, 3], // past the page limit
    [10 * MB, 30, 3],
    [10 * MB, 31, 5],
    [20 * MB, 50, 5],
  ])("%d bytes and %d pages cost %d", (bytes, pages, credits) => {
    expect(attachmentCredits(bytes, pages)).toBe(credits);
  });

  it("refuses a file over 20 MB or 50 pages", () => {
    expect(attachmentCredits(20 * MB + 1, 1)).toBeNull();
    expect(attachmentCredits(MB, 51)).toBeNull();
  });
});

describe("reading an attachment", () => {
  it("prices an image as one page and sends it to Claude as an image", async () => {
    const file = { originalname: "photo.png", mimetype: "image/png", buffer: Buffer.alloc(3 * MB) };
    const attachment = await readAttachment(file);
    expect(attachment).toMatchObject({ name: "photo.png", pages: 1, credits: 3 });
    expect(attachment.block.type).toBe("image");
    expect(attachment.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("counts a PDF's pages to price it", async () => {
    const read = (pages: number) => readAttachment({ originalname: "a.pdf", mimetype: "application/pdf", buffer: blankPdf(pages) });
    expect(await read(3)).toMatchObject({ pages: 3, credits: 1, block: { type: "document" } });
    expect(await read(12)).toMatchObject({ pages: 12, credits: 3 });
    await expect(read(51)).rejects.toThrow("50 pages");
  });

  it("refuses file types Claude can't read", async () => {
    const file = { originalname: "a.zip", mimetype: "application/zip", buffer: Buffer.from("x") };
    await expect(readAttachment(file)).rejects.toBeInstanceOf(AttachmentError);
  });
});
