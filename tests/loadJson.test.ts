import { describe, it, expect } from 'vitest';
import { loadJson } from '../src/sources/loadJson';

const answer = (status: number, body: string) => (async () => new Response(body, { status })) as unknown as typeof fetch;

describe('loadJson', () => {
  it('returns the parsed file', async () => {
    await expect(loadJson('a.json', answer(200, '{"a":1}'))).resolves.toEqual({ a: 1 });
  });
  it('rejects a missing file, naming it', async () => {
    await expect(loadJson('a.json', answer(404, '{}'))).rejects.toThrow('a.json → HTTP 404');
  });
  it('rejects an HTML page served in place of the file', async () => {
    await expect(loadJson('a.json', answer(200, '<!doctype html>'))).rejects.toThrow();
  });
});
