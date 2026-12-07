/** Host names this local-only app answers to. Anything else is a DNS-rebinding attempt. */
const LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]"]);
/** Methods a browser sends without asking the server first can't change anything here, so only these are origin-checked. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const hostname = (host: string) => host.replace(/:\d+$/, "").toLowerCase();

/** The app's own pages send an Origin naming exactly the host:port they were loaded from. */
function isSameOrigin(origin: string, host: string): boolean {
  try {
    const url = new URL(origin);
    return (url.protocol === "http:" || url.protocol === "https:") && url.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false; // includes the literal "null" a sandboxed frame sends
  }
}

/**
 * Why a request must be refused, or null to let it through.
 * - Host: a web page that points its own domain at 127.0.0.1 (DNS rebinding) arrives with that domain here.
 * - Origin: another site's page can POST to the app (e.g. replace the resume); its Origin gives it away.
 *   That includes other local dev servers (localhost on another port), so the Origin must match the Host exactly.
 *   Local tools like curl send no Origin and are allowed.
 */
export function blockedReason(req: { method: string; host: string | null; origin: string | null }): string | null {
  if (!req.host || !LOCAL_HOSTNAMES.has(hostname(req.host))) return `host ${req.host ?? "(none)"} is not this app`;
  if (!SAFE_METHODS.has(req.method.toUpperCase()) && req.origin !== null && !isSameOrigin(req.origin, req.host)) {
    return `origin ${req.origin} may not change data`;
  }
  return null;
}
