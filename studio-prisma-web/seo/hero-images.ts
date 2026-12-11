import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const origin = 'https://azrthnztbdenebqygcmp.supabase.co';
const maxBytes = 4 * 1024 * 1024;

/** Build a mobile-only derivative. Original object and desktop delivery remain intact. */
export async function mobileHeroImages(urls: string[], output: string) {
  const variants: Record<string, string> = {};
  const target = path.join(output, 'assets/hero');
  await mkdir(target, { recursive: true });
  const unique = [...new Set(urls)];
  for (let i = 0; i < unique.length; i += 4) {
    await Promise.all(unique.slice(i, i + 4).map(async raw => {
      try {
        const url = new URL(raw);
        if (url.origin !== origin || url.username || url.password || url.search || url.hash ||
          !/^\/storage\/v1\/object\/public\/movie-images\/[\w-]+\.(?:webp|jpe?g|png)$/i.test(url.pathname)) return;
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3500) });
        if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) return;
        const parts: Uint8Array[] = [];
        let bytes = 0;
        const reader = response.body?.getReader();
        if (!reader) return;
        try {
          for (;;) {
            const {done, value} = await reader.read();
            if (done) break;
            bytes += value.length;
            if (bytes > maxBytes) return;
            parts.push(value);
          }
        } finally {
          void reader.cancel().catch(() => {});
        }
        const original = Buffer.concat(parts);
        const pipeline = sharp(original, { limitInputPixels: 20_000_000 });
        const {format, hasAlpha, pages} = await pipeline.metadata();
        if (!format || !['jpeg', 'png', 'webp'].includes(format) || (pages ?? 1) > 1) return;
        let output = original;
        let extension = format;
        if (!hasAlpha && bytes >= 45_000) {
          const optimized = await pipeline.rotate().resize({width: 1280, withoutEnlargement: true})
            .webp({ quality: 83, smartSubsample: true, effort: 5 }).toBuffer();
          if (optimized.length <= bytes * 0.85) {
            output = optimized;
            extension = 'webp';
          }
        }
        const filename = createHash('sha256').update(output).digest('hex').slice(0, 24) + '.' + extension;
        await writeFile(path.join(target, filename), output);
        variants[raw] = '/assets/hero/' + filename;
      } catch {
        // Source and build remain usable if image delivery is degraded.
      }
    }));
  }
  return variants;
}
