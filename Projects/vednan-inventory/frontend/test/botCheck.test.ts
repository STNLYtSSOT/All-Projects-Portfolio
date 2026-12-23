import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBotCheck, type Turnstile } from '../src/lib/bot-check.ts';

type Calls = Record<'callback' | 'error-callback' | 'expired-callback' | 'before-interactive-callback', (v?: string) => void>;

describe('the bot check on the sign-in page', () => {
  let on: Calls;
  const reset = vi.fn();
  const remove = vi.fn();
  const ask = vi.fn();
  const widget: Turnstile = { render: (_el, o) => ((on = o as unknown as Calls), 'w1'), reset, remove };
  const el = { clientWidth: 380 } as HTMLElement;
  const begin = async (load = () => Promise.resolve(widget)) => {
    const c = createBotCheck(el, 'site-key', ask, load);
    await vi.advanceTimersByTimeAsync(0);
    return c;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it('hands each token out once and fetches the next straight away', async () => {
    const c = await begin();
    on.callback('one');
    expect(await c.take()).toBe('one');
    expect(reset).toHaveBeenCalledTimes(1);
    const next = c.take();
    on.callback('two');
    expect(await next).toBe('two');
  });

  it('does not use a token that has run out', async () => {
    const c = await begin();
    on.callback('old');
    on['expired-callback']();
    const t = c.take();
    on.callback('new');
    expect(await t).toBe('new');
  });

  it('gives up after a while, but waits for someone ticking the box', async () => {
    const c = await begin();
    const slow = c.take();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await slow).toBeUndefined();
    const t = c.take();
    on['before-interactive-callback']();
    expect(ask).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(60_000);
    on.callback('ticked');
    expect(await t).toBe('ticked');
    expect(ask).toHaveBeenLastCalledWith(false);
  });

  it('goes on without a token when Cloudflare cannot be loaded, and tries again next time', async () => {
    let up = false;
    const c = await begin(() => (up ? Promise.resolve(widget) : Promise.reject(new Error('blocked'))));
    expect(await c.take()).toBeUndefined();
    up = true;
    const t = c.take();
    await vi.advanceTimersByTimeAsync(0);
    on.callback('back');
    expect(await t).toBe('back');
  });
});

it('asks search engines not to list the site, and lets them read that', () => {
  const file = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  expect(file('../index.html')).toContain('<meta name="robots" content="noindex, nofollow" />');
  expect(file('../public/robots.txt')).not.toMatch(/^Disallow/m);
});
