/**
 * Small timeout/background helpers used on hot request paths.
 *
 * Why: on slow or unreachable infrastructure (e.g. a shared host whose
 * outbound DB/SMTP connections stall), a single un-bounded `await` can hang
 * an auth request until the browser's fetch timeout fires ("signal timed
 * out"). These helpers make every such wait fail fast and degrade
 * gracefully instead.
 */

/** Resolve with `fallback` if `promise` has not settled within `ms`. */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Run best-effort work in the background without blocking the response.
 * Errors are logged, never thrown into the request.
 */
export function background(task: () => Promise<unknown>): void {
  Promise.resolve()
    .then(task)
    .catch((error) => {
      try {
        console.warn(
          "[background] task failed:",
          error instanceof Error ? error.message : error,
        );
      } catch {}
    });
}
