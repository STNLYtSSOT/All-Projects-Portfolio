import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isApple } from '../src/lib/install.ts';

describe('installing the app', () => {
  it('knows an iPhone and an iPad, and leaves a Mac and Android to their own question', () => {
    const is = (userAgent: string, maxTouchPoints: number) => isApple({ userAgent, maxTouchPoints });
    expect(is('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 5)).toBe(true);
    expect(is('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true); // an iPad
    expect(is('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(is('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5)).toBe(false);
  });

  it('has a manifest whose icons exist at the sizes it says', () => {
    const file = (p: string) => readFileSync(new URL(`../public${p}`, import.meta.url));
    const m = JSON.parse(file('/manifest.webmanifest').toString()) as { display: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] };
    expect(m).toMatchObject({ display: 'standalone', start_url: '/app' });
    for (const i of m.icons) {
      const png = file(i.src);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(i.sizes); // width and height in a PNG's header
    }
    expect(m.icons.map((i) => i.purpose)).toContain('maskable');
  });
});
