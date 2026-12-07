"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Profile } from "@/lib/db/schema";

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string };

const LINK_KEYS = ["linkedin", "github", "portfolio"] as const;

/** The API answers a bad field with zod issues: turn them into "email: Invalid email address". */
function describeError(body: unknown): string {
  const issues = (body as { error?: unknown } | null)?.error;
  if (!Array.isArray(issues) || issues.length === 0) return "Couldn't save. Try again.";
  return issues
    .map((i: { path?: unknown[]; message?: string }) => [i.path?.join("."), i.message].filter(Boolean).join(": "))
    .join(" · ");
}

export function ProfileForm({ initial }: { initial: Profile | null }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const str = (k: string) => String(f.get(k) ?? "");
    const body = {
      fullName: str("fullName"),
      email: str("email"),
      phone: str("phone"),
      location: str("location"),
      workAuth: str("workAuth"),
      needsSponsorship: f.get("needsSponsorship") === "on",
      salaryMin: str("salaryMin"),
      links: Object.fromEntries(LINK_KEYS.map((k) => [k, str(`link_${k}`)]).filter(([, v]) => v)),
    };
    setStatus({ kind: "saving" });
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      setStatus(res.ok ? { kind: "saved" } : { kind: "error", message: describeError(await res.json().catch(() => null)) });
    } catch {
      setStatus({ kind: "error", message: "Couldn't reach the app. Is it still running?" });
    }
  }

  const saved = initial;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>Contact details and work preferences.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={onSubmit}
          onChange={() => status.kind === "saved" && setStatus({ kind: "idle" })}
          className="grid gap-5 sm:grid-cols-2"
        >
          <Field name="fullName" label="Full name" defaultValue={saved?.fullName} autoComplete="name" />
          <Field name="email" label="Email" type="email" defaultValue={saved?.email} autoComplete="email" />
          <Field name="phone" label="Phone" type="tel" defaultValue={saved?.phone} autoComplete="tel" />
          <Field name="location" label="Location" defaultValue={saved?.location} placeholder="Fort Lauderdale, FL" />
          <Field name="workAuth" label="Work authorization" defaultValue={saved?.workAuth} placeholder="US citizen" />
          <Field
            name="salaryMin"
            label="Minimum salary (USD)"
            type="number"
            inputMode="numeric"
            defaultValue={saved?.salaryMin?.toString()}
          />
          {LINK_KEYS.map((k) => (
            <Field key={k} name={`link_${k}`} label={k[0].toUpperCase() + k.slice(1)} type="url" defaultValue={saved?.links?.[k]} />
          ))}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="needsSponsorship" defaultChecked={saved?.needsSponsorship} className="size-4 accent-emerald-500" />
            I need visa sponsorship
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button type="submit" disabled={status.kind === "saving"}>
              {status.kind === "saving" ? "Saving…" : "Save profile"}
            </Button>
            <p role="status" className="text-sm text-muted-foreground">
              {status.kind === "saved" && "Saved."}
              {status.kind === "error" && <span className="text-destructive">{status.message}</span>}
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Field({ name, label, ...rest }: { name: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...rest} defaultValue={rest.defaultValue ?? ""} />
    </div>
  );
}
