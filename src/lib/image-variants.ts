/** Responsive copies generated at upload time for every public image (see media.ts and image-loader.ts). */
export const IMAGE_VARIANT_WIDTHS = [480, 960, 1600] as const;

/** "public/ab/cd.webp" + 480 -> "public/ab/cd-480w.webp" */
export function variantKey(key: string, width: number): string {
  return key.replace(/\.webp$/, `-${width}w.webp`);
}
