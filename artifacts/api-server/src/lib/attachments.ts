import { createHash } from "node:crypto";
import { PDFParse } from "pdf-parse";
import type { Anthropic } from "@workspace/integrations-anthropic-ai";

/**
 * A file attached to a question. It is held in memory only while the answer is
 * made, sent to Claude, then dropped: it is never written to the database or to
 * storage. Only its SHA-256 is kept, for 5 minutes' free follow-ups.
 *
 * Price by size, with a page limit for each size (docs/PRICING.md): Claude bills
 * by pages read, so a short file that is large on disk, or a small file with many
 * pages, falls into the band of whichever limit it passes.
 */
const MB = 1024 * 1024;
export const ATTACHMENT_BANDS = [
  { credits: 1, maxBytes: 2 * MB, maxPages: 10 },
  { credits: 3, maxBytes: 10 * MB, maxPages: 30 },
  { credits: 5, maxBytes: 20 * MB, maxPages: 50 },
] as const;
export const MAX_ATTACHMENT_BYTES = ATTACHMENT_BANDS[ATTACHMENT_BANDS.length - 1]!.maxBytes;

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

/** Attachment credits for a file of this size and page count, or null if it is too big. */
export function attachmentCredits(bytes: number, pages: number): number | null {
  return ATTACHMENT_BANDS.find((band) => bytes <= band.maxBytes && pages <= band.maxPages)?.credits ?? null;
}

export type Attachment = {
  name: string;
  pages: number;
  credits: number;
  sha256: string;
  block: Anthropic.ContentBlockParam;
};

export class AttachmentError extends Error {}

async function pdfPages(data: Buffer): Promise<number> {
  const parser = new PDFParse({ data: new Uint8Array(data) });
  try {
    return (await parser.getInfo()).total;
  } catch {
    throw new AttachmentError("This PDF could not be read. It may be damaged or password-protected.");
  } finally {
    await parser.destroy();
  }
}

/** Checks an uploaded file and prepares it for Claude, still in memory. */
export async function readAttachment(file: { originalname: string; mimetype: string; buffer: Buffer }): Promise<Attachment> {
  const { buffer, mimetype } = file;
  const name = file.originalname.slice(0, 200);
  const data = buffer.toString("base64");
  let pages: number;
  let block: Anthropic.ContentBlockParam;
  if (mimetype === "application/pdf") {
    pages = await pdfPages(buffer);
    block = { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  } else if ((IMAGE_TYPES as readonly string[]).includes(mimetype)) {
    pages = 1;
    block = { type: "image", source: { type: "base64", media_type: mimetype as ImageType, data } };
  } else {
    throw new AttachmentError("IQRA can read PDF files and JPEG, PNG, GIF or WebP images.");
  }
  const credits = attachmentCredits(buffer.length, pages);
  if (credits === null) {
    throw new AttachmentError("Files can be up to 20 MB and 50 pages.");
  }
  return { name, pages, credits, sha256: createHash("sha256").update(buffer).digest("hex"), block };
}
