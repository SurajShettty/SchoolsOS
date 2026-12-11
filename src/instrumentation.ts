/**
 * Runs once when the server starts. On a long-running server (`next dev`, `next start`)
 * it checks every minute for scheduled posts that have gone live and emails them out,
 * by calling the app's own /api/cron/publish route.
 *
 * Serverless hosts (e.g. Vercel) don't keep a process running: there, point a cron at
 * /api/cron/publish instead (see README). Posts still appear on time either way.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL) return; // no long-running process to keep a timer in

  // Without a configured secret, make one for this process so only the app can call the route.
  // It lives on globalThis, not process.env: `next dev` rebuilds process.env when .env files change.
  const g = globalThis as { __sosCronSecret?: string };
  g.__sosCronSecret ||= crypto.randomUUID() + crypto.randomUUID();

  const port = process.env.PORT || "3000";
  const tick = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/cron/publish`, {
        headers: {
          authorization: `Bearer ${process.env.CRON_SECRET || g.__sosCronSecret}`,
          // Links in the emails use this host unless APP_URL is set (which production should do).
          "x-forwarded-host": `localhost:${port}`,
        },
      });
      if (!res.ok) console.error(`Scheduled-post check failed: HTTP ${res.status}`);
    } catch {
      // Server still starting, or briefly unavailable: try again next minute.
    }
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 60_000).unref();
}
