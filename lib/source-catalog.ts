import { GOV_SOURCE } from "@/lib/gov";
import { COMPANY_CHECK_MINUTES } from "@/lib/schedule";

type SourceDef = {
  name: string;
  label: string;
  description: string;
  group: "company" | "board";
  /** Whether it runs before the user has touched its switch. */
  defaultOn: boolean;
  /** .env.local keys it needs (names only). */
  envKeys: readonly string[];
};

const company = (name: string, label: string) =>
  ({
    name,
    label,
    description: `Jobs at watched companies that hire through ${label}. Checked every ${COMPANY_CHECK_MINUTES} minutes.`,
    group: "company",
    defaultOn: true,
    envKeys: [],
  }) as const;

/**
 * Every job source, as Settings lists them, in display order. Pure data so the client Settings card can import it.
 * Descriptions say when each runs: keep them in step with SOURCE_SCHEDULES (lib/schedule.ts).
 */
export const SOURCE_CATALOG = [
  company("greenhouse", "Greenhouse"),
  company("lever", "Lever"),
  company("ashby", "Ashby"),
  company("workable", "Workable"),
  {
    name: "remotive",
    label: "Remotive",
    description: "Remote software-dev feed. Checked hourly.",
    group: "board",
    defaultOn: true,
    envKeys: [],
  },
  {
    name: "remoteok",
    label: "RemoteOK",
    description: "Remote software-dev feed. Checked hourly.",
    group: "board",
    defaultOn: true,
    envKeys: [],
  },
  {
    name: "hn",
    label: "Hacker News",
    description: "This month's “Who is hiring?” thread. Checked daily at 9am.",
    group: "board",
    defaultOn: true,
    envKeys: [],
  },
  {
    name: "jsearch",
    label: "JSearch",
    description:
      "LinkedIn, Indeed, Glassdoor and more via Google for Jobs: 5 searches a day on a free plan of 200 a month. Checked daily at 8am.",
    group: "board",
    defaultOn: true,
    envKeys: ["RAPIDAPI_KEY"],
  },
  {
    name: GOV_SOURCE,
    label: "Government jobs",
    description: "Federal IT jobs from USAJOBS. Checked daily at 7am.",
    group: "board",
    defaultOn: false,
    envKeys: ["USAJOBS_API_KEY", "USAJOBS_EMAIL"],
  },
] as const satisfies readonly SourceDef[];

export type SourceName = (typeof SOURCE_CATALOG)[number]["name"];
export type SourceEntry = (typeof SOURCE_CATALOG)[number];

export const SOURCE_NAMES = SOURCE_CATALOG.map((s) => s.name) as unknown as [SourceName, ...SourceName[]];

export function isSourceName(name: string): name is SourceName {
  return (SOURCE_NAMES as string[]).includes(name);
}
