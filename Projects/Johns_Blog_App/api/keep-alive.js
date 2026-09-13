/* eslint-disable no-undef -- this file runs in Vercel's Node.js runtime,
   not the browser, so `process` is a real global here, not a bug. */

/**
 * Called on a schedule by Vercel Cron (see vercel.json). Does the
 * smallest possible read against Supabase — just enough to register as
 * activity and reset the free-tier project's 7-day inactivity pause
 * timer. Nothing here writes anything or costs meaningful compute.
 */
export default async function handler(req, res) {
  try {
    const url = process.env.VITE_SUPABASE_URL;
    const key = process.env.VITE_SUPABASE_ANON_KEY;

    if (!url || !key) {
      throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in Vercel env vars.');
    }

    const response = await fetch(`${url}/rest/v1/categories?select=id&limit=1`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Supabase responded with ${response.status}`);
    }

    return res.status(200).json({ ok: true, pinged_at: new Date().toISOString() });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}