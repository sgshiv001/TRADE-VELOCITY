import { setTimeout as pause } from "node:timers/promises";

export async function waitForLiveBackend(origin: string, signal: AbortSignal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(90_000)]);
  const readyUrl = new URL("/api/ready", origin);
  while (!deadline.aborted) {
    let response: Response | undefined;
    try {
      response = await fetch(readyUrl, {
        redirect: "error",
        headers: {Accept: "application/json"},
        signal: AbortSignal.any([deadline, AbortSignal.timeout(10_000)]),
      });
      // A cold host can return its own HTML loading page before the app is ready.
      if (response.ok && response.headers.get("content-type")?.includes("application/json")
          && (await response.json())?.status === "ready") return;
    } catch {
      // A transient connection or readiness failure is retried within the startup budget.
    } finally {
      if (response?.body && !response.bodyUsed) void response.body.cancel().catch(() => {});
    }
    await pause(2000, undefined, {signal: deadline});
  }
  deadline.throwIfAborted();
}
