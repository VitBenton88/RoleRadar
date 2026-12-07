import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { appDb } from "@/lib/db/app";
import { resumeFile } from "@/lib/paths";
import { saveProfile } from "@/lib/repo/profile";
import { extractResumeText, isPdf } from "@/lib/resume";

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Missing file" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "File too large (max 10 MB)" }, { status: 400 });

  const buf = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(buf)) return Response.json({ error: "File is not a PDF" }, { status: 400 });

  let resumeText: string;
  try {
    resumeText = await extractResumeText(buf);
  } catch {
    // Corrupt, encrypted or truncated: say so instead of failing with a bare 500.
    return Response.json({ error: "Couldn't read that PDF. Try exporting it again." }, { status: 422 });
  }
  const resumePath = resumeFile();
  await mkdir(path.dirname(resumePath), { recursive: true });
  await writeFile(resumePath, buf);

  await saveProfile(await appDb(), { resumePath, resumeText });
  return Response.json({ chars: resumeText.length, preview: resumeText.slice(0, 400) });
}
