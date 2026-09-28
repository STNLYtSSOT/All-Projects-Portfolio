// api/keep-alive.ts
//
// Supabase's free tier automatically pauses a project after 7 days with
// no API activity. Vercel's cron (see vercel.json) hits this endpoint
// once a day, which makes a real request to Supabase and resets that
// inactivity clock — well within the 7-day window with margin.
//
// Deliberately pings the is_email_flagged RPC rather than any data
// table: it's already intentionally anonymous-callable (built in the
// member-rejection flow to let the signup/login screens check flagged
// emails before a session exists), returns a trivial boolean, and
// touches no real user data — the cleanest possible endpoint for a
// "just keep the project awake" ping.

export default async function handler(
  req: { method?: string },
  res: {
    status: (code: number) => { json: (body: unknown) => void };
  }
) {
  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      // If these aren't set as regular (not "only exposed to the
      // client build") environment variables in the Vercel project,
      // this function can't reach Supabase at all — fail loudly rather
      // than silently doing nothing every day.
      return res.status(500).json({
        error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in this Vercel project\'s environment variables.',
      });
    }

    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/is_email_flagged`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ check_email: 'keepalive@quadraassets.work' }),
    });

    if (!response.ok) {
      const text = await response.text();
      return res.status(502).json({ error: `Supabase ping failed with status ${response.status}: ${text}` });
    }

    return res.status(200).json({ success: true, pingedAt: new Date().toISOString() });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
  }
}
