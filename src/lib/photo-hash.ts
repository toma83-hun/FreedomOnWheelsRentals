/** Small perceptual hash (8×8 average hash) to spot the same picture at different sizes or compressions. */
import sharp from "sharp";

export async function aHash(buf: Buffer): Promise<bigint> {
  const px = await sharp(buf).rotate().resize(8, 8, { fit: "fill" }).grayscale().raw().toBuffer();
  const avg = px.reduce((s, v) => s + v, 0) / px.length;
  let h = BigInt(0);
  for (const v of px) h = (h << BigInt(1)) | (v >= avg ? BigInt(1) : BigInt(0));
  return h;
}

export function hamming(a: bigint, b: bigint) {
  let x = a ^ b, n = 0;
  while (x) { n += Number(x & BigInt(1)); x >>= BigInt(1); }
  return n;
}

/** Up to 4 differing bits of 64 = visually the same photo. */
export const SAME_PHOTO_BITS = 4;
export const hashToHex = (h: bigint) => h.toString(16).padStart(16, "0");
export const hexToHash = (s: string) => BigInt(`0x${s}`);
