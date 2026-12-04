import { Suspense } from "react";
import { appDb } from "@/lib/db/app";
import { isGovJobsEnabled } from "@/lib/repo/settings";
import { SourcesCard } from "./sources-card";

export const metadata = { title: "Settings · RoleRadar" };

async function SettingsContent() {
  const govJobs = await isGovJobsEnabled(await appDb());
  // Only which keys are missing reaches the page, never their values.
  const missingKeys = ["USAJOBS_API_KEY", "USAJOBS_EMAIL"].filter((k) => !process.env[k]);
  return <SourcesCard initialEnabled={govJobs} missingKeys={missingKeys} />;
}

export default function SettingsPage() {
  return (
    <section className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Choose which optional job feeds run.</p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading settings…</p>}>
        <SettingsContent />
      </Suspense>
    </section>
  );
}
