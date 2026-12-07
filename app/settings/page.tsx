import type { Metadata } from "next";
import { Suspense } from "react";
import { appDb } from "@/lib/db/app";
import { getSourceSettings } from "@/lib/repo/settings";
import { SOURCE_CATALOG } from "@/lib/source-catalog";
import { SourcesCard } from "./sources-card";

export const metadata: Metadata = { title: "Settings" };

async function SettingsContent() {
  const all = await getSourceSettings(await appDb());
  const enabled = Object.fromEntries(Object.entries(all).map(([name, s]) => [name, s.enabled]));
  // Only which keys are missing reaches the page, never their values.
  const missingKeys = Object.fromEntries(
    SOURCE_CATALOG.map((s) => [s.name, s.envKeys.filter((k) => !process.env[k])]),
  );
  return <SourcesCard enabled={enabled} missingKeys={missingKeys} />;
}

export default function SettingsPage() {
  return (
    <section className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Choose which job feeds run.</p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading settings…</p>}>
        <SettingsContent />
      </Suspense>
    </section>
  );
}
