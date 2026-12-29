/**
 * The first `max` bytes of an answer, read as they come and stopped there: a site that sends far more, or a small file
 * that unpacks into a huge one, never fills the server's memory. `cut` when there was more.
 */
export async function readUpTo(res: Response, max: number): Promise<{ bytes: Uint8Array; cut: boolean }> {
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the rest of the download.
  if (res.body)
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      parts.push(part);
      size += part.length;
      if (size > max) break;
    }
  return { bytes: new Uint8Array(Buffer.concat(parts).subarray(0, max)), cut: size > max };
}
