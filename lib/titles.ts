const DIRECT = /front[\s-]?end|full[\s-]?stack|\breact\b|\bvue(?:\.?js)?\b|\bui\s+(?:engineer|developer)|\bweb\s+(?:developer|engineer)/;
const ROLE = /\b(?:engineer|developer)\b/;
const AREA = /\b(?:web|ui|frontend)\b/;
const EXCLUDE =
  /\b(?:manager|director|head of|vp|intern|internship|principal|staff|ios|android|mobile|qa|sdet|test|tester)\b/;
const DESIGNER = /\bdesigner\b/;

/** Frontend / fullstack / UI / web engineering roles at IC level (mid–senior). */
export function isRelevantTitle(title: string): boolean {
  const t = title.toLowerCase();
  if (EXCLUDE.test(t)) return false;
  if (DESIGNER.test(t) && !ROLE.test(t)) return false;
  return DIRECT.test(t) || (ROLE.test(t) && AREA.test(t));
}

/** The federal 2210 series' software-development specialty: "IT Specialist (APPSW)", "(APPSW/SYSANALYSIS)". */
const FEDERAL_DEV = /\b(?:it|information technology) specialist\b.*\bappsw\b/;
const FEDERAL_EXCLUDE = /\bsupervisory\b/;

/** isRelevantTitle, plus federal developer titles that never say "frontend". Only for USAJOBS postings. */
export function isRelevantFederalTitle(title: string): boolean {
  const t = title.toLowerCase();
  if (FEDERAL_EXCLUDE.test(t)) return false;
  return isRelevantTitle(title) || (!EXCLUDE.test(t) && FEDERAL_DEV.test(t));
}
