import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deviceName, phoneId } from '../src/lib/phone-alerts.ts';

describe('notifications on this phone', () => {
  it('names the device the way its owner does', () => {
    const is = (userAgent: string, maxTouchPoints = 5) => deviceName({ userAgent, maxTouchPoints });
    expect(is('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Mobile/15E148')).toBe('iPhone');
    expect(is('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('iPad');
    expect(is('Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile')).toBe('phone');
    expect(is('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('computer');
  });

  it('is known to the server by the same mark the server makes', async () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/abc:123';
    expect(await phoneId(endpoint)).toBe(createHash('sha256').update(endpoint).digest('hex'));
  });
});
