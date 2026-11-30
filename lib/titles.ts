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
