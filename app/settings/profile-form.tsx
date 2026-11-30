"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Profile } from "@/lib/db/schema";

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string };

const LINK_KEYS = ["linkedin", "github", "portfolio"] as const;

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
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setStatus(res.ok ? { kind: "saved" } : { kind: "error", message: "Check the highlighted values and try again." });
  }

  const p = initial;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>Contact details and work preferences.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2">
          <Field name="fullName" label="Full name" defaultValue={p?.fullName} autoComplete="name" />
          <Field name="email" label="Email" type="email" defaultValue={p?.email} autoComplete="email" />
          <Field name="phone" label="Phone" type="tel" defaultValue={p?.phone} autoComplete="tel" />
          <Field name="location" label="Location" defaultValue={p?.location} placeholder="Fort Lauderdale, FL" />
          <Field name="workAuth" label="Work authorization" defaultValue={p?.workAuth} placeholder="US citizen" />
          <Field
            name="salaryMin"
            label="Minimum salary (USD)"
            type="number"
            inputMode="numeric"
            defaultValue={p?.salaryMin?.toString()}
          />
          {LINK_KEYS.map((k) => (
            <Field key={k} name={`link_${k}`} label={k[0].toUpperCase() + k.slice(1)} type="url" defaultValue={p?.links?.[k]} />
          ))}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="needsSponsorship" defaultChecked={p?.needsSponsorship} className="size-4 accent-emerald-500" />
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
