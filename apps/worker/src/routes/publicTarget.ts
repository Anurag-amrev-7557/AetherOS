import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;

export interface PinnedPublicTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

type ResolvedAddress = { address: string; family: number };
type ResolveHostname = (hostname: string) => Promise<ResolvedAddress[]>;

function isPrivateIpv4(address: string): boolean {
  const octets = address.split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }

  const [a = 0, b = 0, c = 0] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function parseIpv6(address: string): number[] | null {
  let value = address.toLowerCase().split('%')[0] ?? '';

  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':');
    const ipv4 = value.slice(lastColon + 1);
    if (isIP(ipv4) !== 4) return null;
    const octets = ipv4.split('.').map(Number);
    const high = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0);
    const low = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0);
    value = `${value.slice(0, lastColon + 1)}${high.toString(16)}:${low.toString(16)}`;
  }

  const halves = value.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const zerosToInsert = 8 - left.length - right.length;
  if ((halves.length === 1 && zerosToInsert !== 0) || zerosToInsert < 0) {
    return null;
  }

  const groups = [
    ...left,
    ...(halves.length === 2 ? Array(zerosToInsert).fill('0') : []),
    ...right,
  ];
  if (
    groups.length !== 8 ||
    groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))
  ) {
    return null;
  }
  return groups.map((group) => Number.parseInt(group, 16));
}

function isPrivateIpv6(address: string): boolean {
  const groups = parseIpv6(address);
  if (!groups) return true;

  const first = groups[0] ?? 0;
  const second = groups[1] ?? 0;
  const allZero = groups.every((group) => group === 0);
  const loopback =
    groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1;

  return (
    allZero ||
    loopback ||
    (first & 0xe000) !== 0x2000 ||
    (first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) ||
    first === 0x2002
  );
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !isPrivateIpv4(address);
  if (family === 6) return !isPrivateIpv6(address);
  return false;
}

export async function resolvePublicTarget(
  rawUrl: string,
  resolveHostname: ResolveHostname = (hostname) =>
    lookup(hostname, { all: true, verbatim: true }),
): Promise<PinnedPublicTarget> {
  const url = new URL(rawUrl);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error('Unsupported archive URL');
  }
  if (
    (url.protocol === 'http:' && url.port && url.port !== '80') ||
    (url.protocol === 'https:' && url.port && url.port !== '443')
  ) {
    throw new Error('Unsupported archive URL port');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(hostname);
  const addresses =
    family === 0
      ? await resolveHostname(hostname)
      : [{ address: hostname, family }];

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new Error('Archive target must resolve only to public addresses');
  }

  const target = addresses[0];
  if (!target || (target.family !== 4 && target.family !== 6)) {
    throw new Error('Archive target has no supported public address');
  }

  return {
    url,
    address: target.address,
    family: target.family,
  };
}

export async function requestPublicHtml(
  target: PinnedPublicTarget,
): Promise<{ statusCode: number; contentType: string; body: string }> {
  const transport = target.url.protocol === 'https:' ? httpsRequest : httpRequest;

  return await new Promise((resolve, reject) => {
    const request = transport(
      target.url,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'AetherOS-Archiver/1.0 (+local-first)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
        },
        servername: isIP(target.url.hostname.replace(/^\[|\]$/g, ''))
          ? undefined
          : target.url.hostname,
        lookup: (_hostname, options, callback) => {
          if (typeof options === 'object' && options.all) {
            callback(null, [
              { address: target.address, family: target.family },
            ]);
          } else {
            callback(null, target.address, target.family);
          }
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const statusCode = response.statusCode ?? 502;
        const contentType = response.headers['content-type'] ?? '';

        response.on('data', (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buffer.byteLength;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            request.destroy(new Error('Upstream response exceeds size limit'));
            return;
          }
          chunks.push(buffer);
        });
        response.on('end', () => {
          resolve({
            statusCode,
            contentType,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        response.on('error', reject);
      },
    );

    const deadline = setTimeout(() => {
      request.destroy(new Error('Archive target timed out'));
    }, REQUEST_TIMEOUT_MS);
    request.once('close', () => clearTimeout(deadline));
    request.setTimeout(REQUEST_TIMEOUT_MS, () => {
      request.destroy(new Error('Archive target timed out'));
    });
    request.on('error', reject);
    request.end();
  });
}
