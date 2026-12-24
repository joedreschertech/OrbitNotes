const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const IMAGE_ACCEPT = IMAGE_TYPES.join(',');
export type ImportedImage = { src: string; alt: string };
const FILE_ERROR = 'Choose a PNG, JPEG, WebP or GIF image up to 2 MB.';
export async function importImageFile(file: File): Promise<ImportedImage> {
  if (!IMAGE_TYPES.includes(file.type) || file.size > 2 * 1024 * 1024) throw new Error(FILE_ERROR);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The image could not be read. Please choose it again.'));
    reader.onload = () => typeof reader.result === 'string' ? resolve({ src: reader.result, alt: file.name }) : reject(new Error(FILE_ERROR));
    reader.readAsDataURL(file);
  });
}
export function imageTransferURL(transfer: DataTransfer, allowAnyURL = false): string | null {
  const html = transfer.getData('text/html');
  const source = html ? new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.getAttribute('src') : null;
  const value = source || transfer.getData('text/uri-list').split('\n').find(line => line.trim() && !line.startsWith('#')) || transfer.getData('text/plain');
  try {
    const url = new URL(value?.trim() || '');
    return ['http:', 'https:'].includes(url.protocol) && (allowAnyURL || source || /\.(?:png|jpe?g|webp|gif)(?:$|[?#])/i.test(url.href) || transfer.types.includes('text/uri-list')) ? url.href : null;
  } catch { return null; }
}
export async function importImageURL(value: string): Promise<ImportedImage> {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('Enter a valid http:// or https:// image link.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Enter a valid http:// or https:// image link.');
  if (window.joeDesktop?.importImageURL) {
    const result = await window.joeDesktop.importImageURL(url.href);
    if (!result.ok) throw new Error(result.error || 'The image could not be imported. Try choosing the image file instead.');
    return { src: result.src, alt: result.alt || 'Imported image' };
  }
  const response = await fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('The image link could not be opened. Try choosing the image file instead.');
  const type = response.headers.get('content-type')?.split(';')[0] || '';
  if (!IMAGE_TYPES.includes(type)) throw new Error('That link does not point to a PNG, JPEG, WebP or GIF image.');
  if (Number(response.headers.get('content-length')) > 2 * 1024 * 1024) throw new Error(FILE_ERROR);
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The image link returned an empty image.');
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new Error(FILE_ERROR); }
      chunks.push(new Uint8Array(part.value));
    }
  } finally { reader.releaseLock(); }
  return importImageFile(new File(chunks, decodeURIComponent(url.pathname.split('/').pop() || 'Imported image'), { type }));
}
