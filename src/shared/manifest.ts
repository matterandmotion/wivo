import type { Format } from '../images/types.js'
import type { Mode, Role } from '../images/plan.js'
import type { Use } from '../videos/plan.js'

export const MANIFEST = 'manifest.json'
/** Identifies a manifest.json written by wivo. */
export const GENERATOR = 'wivo'
/** The image optimizer's manifests have the same image entries, so wivo takes them over. */
const IMAGE_OPTIMIZER = 'image-optimizer'

export interface ManifestImage {
  name: string
  role: Role
  mode: Mode
  /** The source's file name (not its path), size and bytes. */
  source: { file: string; width: number; height: number; bytes: number }
  /** Average colour, or null for images with transparency. */
  color: string | null
  /** Responsive sets only: the `sizes` value and the `<picture>` markup. */
  sizes?: string
  html?: string
  outputs: { file: string; format: Format; width: number; height: number; bytes: number }[]
}

export interface ManifestVideo {
  name: string
  use: Use
  source: {
    file: string
    width: number
    height: number
    duration: number
    fps: number
    bytes: number
    codec: string
    hdr: 'hlg' | 'pq' | null
  }
  outputs: {
    file: string
    /** For `<source type>`, e.g. `avc1.64001f`. */
    codec: string
    width: number
    height: number
    fps: number
    duration: number
    audio: boolean
    bytes: number
  }[]
  poster: { file: string; width: number; height: number; bytes: number }
  html: string
}

export interface Manifest {
  generator: typeof GENERATOR
  images?: ManifestImage[]
  videos?: ManifestVideo[]
}

/**
 * Adds entries to a folder's manifest, replacing those with the same name. `existing` is the
 * folder's current manifest.json, or null if there's none. Returns null when that file wasn't
 * written by wivo or the image optimizer (e.g. a web app manifest): it's left alone.
 */
export function mergeManifest(
  existing: string | null,
  add: { images?: ManifestImage[]; videos?: ManifestVideo[] },
): string | null {
  let images: ManifestImage[] = []
  let videos: ManifestVideo[] = []
  if (existing !== null) {
    let old: { generator?: unknown; mode?: Mode; images?: unknown; videos?: unknown }
    try {
      old = JSON.parse(existing)
    } catch {
      return null
    }
    if (old?.generator === GENERATOR) {
      images = Array.isArray(old.images) ? old.images : []
      videos = Array.isArray(old.videos) ? old.videos : []
    } else if (old?.generator === IMAGE_OPTIMIZER && Array.isArray(old.images)) {
      // Its mode is per file, not per image.
      images = old.images.map((i: Omit<ManifestImage, 'mode'>) => ({ ...i, mode: old.mode! }))
    } else return null
  }
  const merge = <T extends { name: string }>(kept: T[], added: T[] = []) => {
    const names = new Set(added.map((e) => e.name))
    return [...kept.filter((e) => !names.has(e.name)), ...added].sort((a, b) =>
      a.name.localeCompare(b.name),
    )
  }
  images = merge(images, add.images)
  videos = merge(videos, add.videos)
  const manifest: Manifest = {
    generator: GENERATOR,
    ...(images.length && { images }),
    ...(videos.length && { videos }),
  }
  return JSON.stringify(manifest, null, 2) + '\n'
}
