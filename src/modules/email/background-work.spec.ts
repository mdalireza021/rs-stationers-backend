import { Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { DetachedBackgroundWork } from './background-work.js';

vi.mock('@vercel/functions', () => ({ waitUntil: vi.fn() }));

/** The promise handed to `waitUntil` on its last call. */
const extended = () => vi.mocked(waitUntil).mock.lastCall![0];

describe('DetachedBackgroundWork', () => {
  const background = new DetachedBackgroundWork();

  beforeEach(() => {
    vi.mocked(waitUntil).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts the work without waiting, keeping the function alive until it settles', async () => {
    let finish!: () => void;
    const work = vi.fn(
      () => new Promise<void>((resolve) => (finish = () => resolve())),
    );

    background.run('Sending queued emails', work);
    expect(waitUntil).toHaveBeenCalledTimes(1);

    let settled = false;
    void extended().then(() => (settled = true));
    await Promise.resolve();
    await Promise.resolve();
    expect(work).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);

    finish();
    await extended();
    expect(settled).toBe(true);
  });

  it('logs a failure, without credentials, instead of throwing it', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    expect(() =>
      background.run('Sending queued emails', () =>
        Promise.reject(
          new Error('connect ECONNREFUSED smtp://user:secret@smtp.rs.example'),
        ),
      ),
    ).not.toThrow();
    await expect(extended()).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(
      expect.stringMatching(/^Sending queued emails failed: .*ECONNREFUSED/),
    );
    expect(error).not.toHaveBeenCalledWith(expect.stringContaining('secret'));
  });

  it('catches work that throws before returning a promise', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    background.run('Broken work', () => {
      throw new Error('boom');
    });
    await expect(extended()).resolves.toBeUndefined();
  });
});
