import { beforeEach, describe, expect, it, vi } from 'vitest';

const manifest = {
  appUrl: 'https://app.example.com',
  email: 'a@b.com',
  appName: 'My App',
};
const init = vi.fn();

vi.mock('./provider.js', () => ({ getTrezorManifest: () => manifest }));
vi.mock('./utils.js', () => ({ getTrezorModule: async () => ({ init }) }));

const trezorError = (code: string) => Object.assign(new Error(code), { code });

describe('initTrezor', () => {
  let initTrezor: () => Promise<void>;

  beforeEach(async () => {
    init.mockReset();
    // The initialized flag lives in the module, so each test needs a fresh one.
    vi.resetModules();
    ({ initTrezor } = await import('./init.js'));
  });

  it('initializes only once', async () => {
    await initTrezor();
    await initTrezor();

    expect(init).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenCalledWith({ manifest });
  });

  it('uses Suite Web when the browser blocks local network access', async () => {
    init.mockRejectedValueOnce(
      trezorError('Browser_LocalNetworkPermissionMissing')
    );

    await initTrezor();

    expect(init).toHaveBeenCalledTimes(2);
    expect(init).toHaveBeenLastCalledWith({ manifest, coreMode: 'suite-web' });
  });

  it('rethrows other errors and lets the next call retry', async () => {
    init.mockRejectedValueOnce(trezorError('Init_ManifestMissing'));

    await expect(initTrezor()).rejects.toThrow('Init_ManifestMissing');
    expect(init).toHaveBeenCalledTimes(1);

    await initTrezor();
    expect(init).toHaveBeenCalledTimes(2);
  });
});
