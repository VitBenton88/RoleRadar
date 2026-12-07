const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Serialize calls and space their starts at least 60000/rpm ms apart. */
export function createRateLimiter(rpm: number) {
  const interval = 60_000 / rpm;
  let nextAt = 0;
  let chain: Promise<unknown> = Promise.resolve();

  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(async () => {
      const wait = nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      nextAt = Date.now() + interval;
      return fn();
    });
    chain = run.catch(() => undefined);
    return run;
  };
}
