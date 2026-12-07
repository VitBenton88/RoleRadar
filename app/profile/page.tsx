import type { Metadata } from "next";
import { Suspense } from "react";
import { appDb } from "@/lib/db/app";
import { getProfile } from "@/lib/repo/profile";
import { ProfileForm } from "./profile-form";
import { ResumeUpload } from "./resume-upload";

export const metadata: Metadata = { title: "Profile" };

async function ProfileContent() {
  const profile = await getProfile(await appDb());
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <ProfileForm initial={profile} />
      <ResumeUpload
        initialChars={profile?.resumeText?.length ?? 0}
        initialPreview={profile?.resumeText?.slice(0, 400) ?? ""}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <section className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="text-sm text-muted-foreground">
          Your profile and resume are used for fit scoring and, later, for filling applications.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading profile…</p>}>
        <ProfileContent />
      </Suspense>
    </section>
  );
}
