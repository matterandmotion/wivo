import type Vips from 'wasm-vips'
import { JPEG } from '../images/vips-pipeline.js'
import type { RgbaImage } from './types.js'

/** Poster quality: the poster is often the page's largest image, so its bytes matter. */
export const POSTER_QUALITY = 80

/**
 * The poster JPEG, from a frame of the encoded video (not the source), so it matches the first
 * frame exactly and nothing jumps when playback starts. Progressive mozjpeg, as in the image
 * optimizer, with no metadata.
 */
export function posterJpeg(vips: typeof Vips, frame: RgbaImage): Uint8Array {
  const rgba = vips.Image.newFromMemory(
    new Uint8Array(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength),
    frame.width,
    frame.height,
    4,
    vips.BandFormat.uchar,
  )
  const rgb = rgba.extractBand(0, { n: 3 })
  rgba.delete()
  const srgb = rgb.copy({ interpretation: 'srgb' })
  rgb.delete()
  try {
    return srgb.writeToBuffer('.jpg', { Q: POSTER_QUALITY, ...JPEG }) as Uint8Array
  } finally {
    srgb.delete()
  }
}
