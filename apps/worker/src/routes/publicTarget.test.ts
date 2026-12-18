import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPublicAddress, resolvePublicTarget } from './publicTarget.js';

describe('public archive targets', () => {
  it('rejects private and special-use IPv4 and IPv6 addresses', () => {
    for (const address of [
      '127.0.0.1',
      '10.0.0.5',
      '169.254.169.254',
      '192.168.1.1',
      '224.0.0.1',
      '::1',
      'fc00::1',
      'fe80::1',
      '2001:db8::1',
      '::ffff:127.0.0.1',
    ]) {
      assert.equal(isPublicAddress(address), false, address);
    }

    assert.equal(isPublicAddress('8.8.8.8'), true);
    assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
  });

  it('rejects a DNS answer containing any private address', async () => {
    await assert.rejects(
      resolvePublicTarget('https://example.com', async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]),
      /public addresses/,
    );
  });

  it('pins the request to a resolved public address', async () => {
    const target = await resolvePublicTarget(
      'https://example.com',
      async () => [
        { address: '93.184.216.34', family: 4 },
      ],
    );
    assert.equal(target.address, '93.184.216.34');
    assert.equal(target.family, 4);
    assert.equal(target.url.href, 'https://example.com/');
  });

  it('rejects credentials and nonstandard ports', async () => {
    await assert.rejects(
      resolvePublicTarget('https://user:pass@example.com'),
      /Unsupported archive URL/,
    );
    await assert.rejects(
      resolvePublicTarget('http://example.com:8080'),
      /Unsupported archive URL port/,
    );
  });
});
