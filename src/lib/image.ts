export type ImageType = 'image/webp' | 'image/jpeg'

/**
 * The real format of an uploaded image from its first bytes (the declared type is not trusted).
 * Only the two formats the phone produces: WebP and JPEG.
 */
export function imageType(bytes: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  return null
}
