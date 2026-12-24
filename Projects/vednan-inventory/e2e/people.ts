/** The test staff, one per role, shared by the test server and the tests. */
import { createHmac } from 'node:crypto';

export const E2E_PASSWORD = 'e2e-clinic-password-2026';
export const E2E_PIN = '135790';
export const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

export type Role = 'admin' | 'manager' | 'storekeeper' | 'accounts' | 'viewer';
export const PEOPLE: { username: string; name: string; role: Role }[] = [
  { username: 'ama', name: 'Ama Owusu', role: 'admin' },
  { username: 'adwoa', name: 'Adwoa Sarpong', role: 'admin' },
  { username: 'kwame', name: 'Kwame Asante', role: 'manager' },
  { username: 'efua', name: 'Efua Boateng', role: 'storekeeper' },
  { username: 'yaw', name: 'Yaw Mensah', role: 'accounts' },
  { username: 'akosua', name: 'Akosua Darko', role: 'viewer' },
];

function base32(s: string) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let v = 0;
  const out: number[] = [];
  for (const c of s) {
    v = (v << 5) | A.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((v >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** The 6-digit code an authenticator app would show now (or `steps` periods later). */
export function totp(steps = 0) {
  const m = Buffer.alloc(8);
  m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + steps));
  const h = createHmac('sha1', base32(TOTP_SECRET)).update(m).digest();
  const o = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
