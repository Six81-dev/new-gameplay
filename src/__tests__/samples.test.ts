// @ts-expect-error -- the game has no Node types; tests run in Node
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAMPLE_FILES } from '../launch/samples';

describe('Great Bell recordings', () => {
  const wanted = Object.values(SAMPLE_FILES).flat().map((f) => `${f}.mp3`);
  it('ships a file for every sound', () => {
    expect(wanted.filter((f) => !existsSync(`public/sfx/${f}`))).toEqual([]);
  });
  it('ships nothing it does not use', () => {
    expect(readdirSync('public/sfx').filter((f: string) => !wanted.includes(f))).toEqual([]);
  });
});
