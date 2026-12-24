import { describe, expect, it } from 'vitest';
import { firstName, initials } from '../src/lib/names.ts';

describe('names', () => {
  it.each([
    ['Nana Yeboah', 'Nana', 'NY'],
    ['Dr. (DENT) Nana Yeboah', 'Nana', 'NY'],
    ['Dr (Mrs) Akosua Darko-Mensah', 'Akosua', 'AD'],
    ['Ama', 'Ama', 'A'],
    ['Dr.', 'Dr.', 'D'],
    ['Élodie Ansah', 'Élodie', 'ÉA'],
    ['', '', ''],
  ])('%s', (name, first, letters) => {
    expect(firstName(name)).toBe(first);
    expect(initials(name)).toBe(letters);
  });
});
