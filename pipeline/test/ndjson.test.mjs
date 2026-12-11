import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readNdjson } from '../src/ndjson.mjs';

const collect = async (file) => {
  const out = [];
  for await (const record of readNdjson(file)) out.push(record);
  return out;
};

describe('readNdjson', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ndjson-'));

  it('yields each record in order and skips blank lines', async () => {
    const file = join(dir, 'games.ndjson');
    writeFileSync(file, '{"id":"a"}\n\n{"id":"b","tier":"GOLD"}\r\n{"id":"c"}\n');
    expect(await collect(file)).toEqual([{ id: 'a' }, { id: 'b', tier: 'GOLD' }, { id: 'c' }]);
  });

  it('reads a last line with no newline and an empty file', async () => {
    const last = join(dir, 'last.ndjson');
    writeFileSync(last, '{"id":"a"}\n{"id":"b"}');
    expect(await collect(last)).toEqual([{ id: 'a' }, { id: 'b' }]);
    const empty = join(dir, 'empty.ndjson');
    writeFileSync(empty, '');
    expect(await collect(empty)).toEqual([]);
  });

  it('accepts a file URL, as the collector passes', async () => {
    const file = join(dir, 'url.ndjson');
    writeFileSync(file, '{"id":"x"}\n');
    expect(await collect(new URL(`file://${file}`))).toEqual([{ id: 'x' }]);
  });
});
