export function safeLink(raw: string): string | null {
  const input = raw.trim();
  if (!input || /[\s\\]/.test(input)) return null;
  if (/^(mailto|tel):.+/i.test(input)) return input;
  const value = /^[a-z][\w+.-]*:/i.test(input) ? input : 'https://' + input;
  try {
    const url = new URL(value);
    if (!/^https?:\/\//i.test(value) || url.username || url.password) return null;
    return value;
  } catch {
    return null;
  }
}

export type Preview = { kind: 'image' | 'pdf'; src: string };

export function webPreview(raw: string): Preview | null {
  const href = safeLink(raw);
  if (!href || !/^https:\/\//i.test(href)) return null;
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname;
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const match =
      /^\/(file|document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/|$)/.exec(
        path,
      );
    const id =
      match?.[2] ??
      (host === 'drive.google.com' && path === '/open' && url.searchParams.get('id'));
    if (!id || !/^[\w-]+$/.test(id)) return null;
    const preview = new URL('https://drive.google.com/thumbnail');
    preview.searchParams.set('id', id);
    preview.searchParams.set('sz', 'w1000');
    const key = url.searchParams.get('resourcekey');
    if (key) preview.searchParams.set('resourcekey', key);
    return { kind: 'image', src: preview.href };
  }
  if (['youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) {
    const id =
      host === 'youtu.be'
        ? path.slice(1)
        : (url.searchParams.get('v') ?? /^\/(?:shorts|embed)\/([\w-]+)/.exec(path)?.[1]);
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return { kind: 'image', src: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' };
  }
  if (/\.(png|jpe?g|webp|avif|gif)$/i.test(path)) return { kind: 'image', src: href };
  if (/\.pdf$/i.test(path)) return { kind: 'pdf', src: href };
  return null;
}
