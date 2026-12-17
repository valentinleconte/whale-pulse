import { describe, it, expect, vi } from 'vitest';
import { postInfo } from '../src/sources/hlInfo';

describe('postInfo', () => {
  it('retries after HTTP 429 then resolves', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [1] });
    await expect(postInfo({ type: 'x' }, f as unknown as typeof fetch, { retries: 2, baseDelayMs: 1 })).resolves.toEqual([1]);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('gives up after the retries', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 429 });
    await expect(postInfo({ type: 'x' }, f as unknown as typeof fetch, { retries: 1, baseDelayMs: 1 })).rejects.toThrow('429');
    expect(f).toHaveBeenCalledTimes(2);
  });
});
