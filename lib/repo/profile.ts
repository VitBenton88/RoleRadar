import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { profile, type Profile } from "@/lib/db/schema";

export type ProfileInput = Partial<Omit<Profile, "id">>;

const ID = 1;

export async function getProfile(db: Db): Promise<Profile | null> {
  const [row] = await db.select().from(profile).where(eq(profile.id, ID));
  return row ?? null;
}

export async function saveProfile(db: Db, input: ProfileInput): Promise<Profile> {
  const insert = db.insert(profile).values({ ...input, id: ID });
  await (Object.keys(input).length
    ? insert.onConflictDoUpdate({ target: profile.id, set: input })
    : insert.onConflictDoNothing());
  return (await getProfile(db))!;
}

const profileInputSchema = z
  .object({
    fullName: z.string().trim(),
    email: z.union([z.literal(""), z.email()]),
    phone: z.string().trim(),
    location: z.string().trim(),
    links: z.record(z.string(), z.string().trim()),
    workAuth: z.string().trim(),
    needsSponsorship: z.boolean(),
    salaryMin: z.preprocess(
      (v) => (v === "" || v === null ? null : Number(v)),
      z.number().int().nonnegative().nullable(),
    ),
  })
  .partial()
  .strip();

/** Validates user-editable profile fields; resume fields are set only by the upload route. */
export function parseProfileInput(raw: unknown): ProfileInput {
  return profileInputSchema.parse(raw);
}
