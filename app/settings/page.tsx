import { Suspense } from "react";
import { appDb } from "@/lib/db/app";
import { getProfile } from "@/lib/repo/profile";
import { isGovJobsEnabled } from "@/lib/repo/settings";
import { ProfileForm } from "./profile-form";
import { ResumeUpload } from "./resume-upload";
import { SourcesCard } from "./sources-card";

export const metadata = { title: "Settings · RoleRadar" };

async function SettingsContent() {
  const db = await appDb();
  const [profile, govJobs] = await Promise.all([getProfile(db), isGovJobsEnabled(db)]);
  // Only which keys are missing reaches the page, never their values.
  const missingKeys = ["USAJOBS_API_KEY", "USAJOBS_EMAIL"].filter((k) => !process.env[k]);
  return (
    <div className="space-y-8">
      <SourcesCard initialEnabled={govJobs} missingKeys={missingKeys} />
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <ProfileForm initial={profile} />
        <ResumeUpload
          initialChars={profile?.resumeText?.length ?? 0}
          initialPreview={profile?.resumeText?.slice(0, 400) ?? ""}
        />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <section className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Your profile and resume are used for fit scoring and, later, for filling applications. Job sources choose which optional feeds run.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading profile…</p>}>
        <SettingsContent />
      </Suspense>
    </section>
  );
}
