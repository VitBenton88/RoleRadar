"use client";

import { useRef, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function ResumeUpload({ initialChars, initialPreview }: { initialChars: number; initialPreview: string }) {
  const [chars, setChars] = useState(initialChars);
  const [preview, setPreview] = useState(initialPreview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch("/api/resume", { method: "POST", body });
    const data = await res.json().catch(() => ({ error: "Upload failed" }));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Upload failed");
    setChars(data.chars);
    setPreview(data.preview);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Resume</CardTitle>
        <CardDescription>PDF only. Stored on this computer, next to the database.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) void upload(file);
          }}
          className={cn(
            "flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-8 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground",
            dragging && "border-emerald-500/60 text-foreground",
          )}
        >
          <Upload className="size-5" aria-hidden />
          {busy ? "Extracting text…" : "Drop a PDF or click to choose"}
        </button>
        <input
          ref={input}
          type="file"
          accept="application/pdf"
          className="sr-only"
          aria-label="Resume PDF"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        {chars > 0 ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <FileText className="size-3.5" aria-hidden /> {chars.toLocaleString()} characters extracted
            </p>
            <p className="line-clamp-6 rounded-md bg-muted/50 p-3 font-mono text-xs leading-relaxed">{preview}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No resume yet. Scoring stays off until you add one.</p>
        )}
      </CardContent>
    </Card>
  );
}
