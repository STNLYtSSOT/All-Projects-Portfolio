/** Names as people say them: "Dr. (DENT) Nana Yeboah" is Nana, with NY in the circle. */
const TITLES = /^(dr|mr|mrs|ms|miss|prof|professor|rev|reverend|pharm|hon|sir|madam|nurse|sister|matron)\.?$/i;

function parts(name: string): string[] {
  const all = name.split(/\s+/).filter(Boolean);
  const own = name
    .replace(/\([^)]*\)?/g, ' ')
    .split(/\s+/)
    .filter((p) => /\p{L}/u.test(p) && !TITLES.test(p));
  return own.length ? own : all;
}

export const firstName = (name: string) => parts(name)[0] ?? name;

export const initials = (name: string) =>
  parts(name)
    .slice(0, 2)
    .map((p) => p.match(/\p{L}/u)?.[0] ?? p[0])
    .join('')
    .toUpperCase();
