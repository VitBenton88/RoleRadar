import { extractText, getDocumentProxy } from "unpdf";

const PDF_MAGIC = "%PDF-";

export function isPdf(buf: Uint8Array): boolean {
  return new TextDecoder().decode(buf.subarray(0, 5)) === PDF_MAGIC;
}

export async function extractResumeText(buf: Uint8Array): Promise<string> {
  if (!isPdf(buf)) throw new Error("File is not a PDF");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return text.replace(/\s+/g, " ").trim();
}
