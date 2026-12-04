// next/image loader: picks the smallest pre-generated copy of an uploaded photo that is at least as wide
// as the browser needs. No image is ever resized at request time. Other images are served unchanged.
import { IMAGE_VARIANT_WIDTHS } from "./image-variants";

export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }): string {
  if (!src.startsWith("/media/") || !src.endsWith(".webp")) return src;
  const w = IMAGE_VARIANT_WIDTHS.find((v) => v >= width);
  return w ? src.replace(/\.webp$/, `-${w}w.webp`) : src;
}
