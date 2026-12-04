import { protocol } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { AUDIO_TYPES, isAudioPath } from '../shared/data.ts';
import { getLibraryRoot } from './settings.ts';
import { parseRange } from './http-range.ts';
import { ART_NAME, artDir } from './store.ts';

/** Must run before app ready. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'echo-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  ]);
}

// The renderer is file:// (prod) or http://localhost (dev): fetch()/decodeAudioData of these URLs needs CORS.
const CORS = { 'Access-Control-Allow-Origin': '*' };
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response(null, { status: code, headers: { ...CORS, ...headers } });

export function registerMediaProtocol(): void {
  protocol.handle('echo-media', async (request) => {
    const root = getLibraryRoot();
    if (!root) return status(404);
    let url: URL;
    let rel: string;
    try {
      url = new URL(request.url);
      rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      return status(400);
    }
    if (url.hostname === 'art') {
      // Fixed name shape (no separators), so it can't leave the art folder.
      if (!ART_NAME.test(rel)) return status(403);
      try {
        const body = await fs.promises.readFile(path.join(artDir(root), rel));
        return new Response(body, { status: 200, headers: { ...CORS, 'Content-Type': 'image/webp' } });
      } catch {
        return status(404);
      }
    }
    const abs = path.resolve(root, rel);
    const inside = path.relative(root, abs);
    if (!rel || inside.startsWith('..') || path.isAbsolute(inside) || !isAudioPath(rel)) return status(403);

    let size: number;
    try {
      const st = await fs.promises.stat(abs);
      if (!st.isFile()) return status(404);
      size = st.size;
    } catch {
      return status(404);
    }

    const type = AUDIO_TYPES[abs.slice(abs.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
    if (size === 0) return new Response(null, { status: 200, headers: { ...CORS, 'Content-Type': type, 'Content-Length': '0' } });
    const range = parseRange(request.headers.get('range'), size);
    if (range === 'invalid') return status(416, { 'Content-Range': `bytes */${size}` });
    const { start, end } = range ?? { start: 0, end: size - 1 };
    const headers: Record<string, string> = {
      ...CORS,
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
    };
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    const body = Readable.toWeb(fs.createReadStream(abs, { start, end })) as unknown as ReadableStream;
    return new Response(body, { status: range ? 206 : 200, headers });
  });
}
