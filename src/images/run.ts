import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { writeOutputs } from '../shared/files.js'
import type { ManifestImage } from '../shared/manifest.js'
import { outputName } from '../shared/naming.js'
import type { ImageEngine } from './engine.js'
import { HEIF_HEAD_BYTES, isHevcHeif } from './heif.js'
import { planVariants, type Mode, type QualityLevel, type Role } from './plan.js'
import { imgMarkup, pictureMarkup, SIZES, type Markup } from './snippet.js'
import type { Format } from './types.js'
import { probe, processImage } from './vips-pipeline.js'

export interface ImageSettings {
  mode: Mode
  /** `auto`: Graphic for detected graphics (logos, screenshots), Content for photos. */
  role: Role | 'auto'
  quality: QualityLevel
  /** Longest width of a master. */
  masterWidth: number
  /** URL path of the output folder, for the markup. */
  path: string
  markup: Markup
  /** The average colour as the `<img>` background while it loads. */
  placeholder: boolean
}

export interface ImageOutput {
  /** Path of the written file (or the file that would be written). */
  file: string
  format: Format
  width: number
  height: number
  /** Null in a dry run. */
  bytes: number | null
}

export interface ImageResult {
  source: string
  /** Base name of the outputs, e.g. `img-4821-final`. */
  name: string
  bytes: number
  kind: 'photo' | 'graphic' | null
  role: Role | null
  mode: Mode
  width: number | null
  height: number | null
  color: string | null
  outputs: ImageOutput[]
  /** `<picture>` for a responsive set, `<img>` for a master. */
  markup: string | null
  /** The `sizes` value in the markup (responsive sets). */
  sizes: string | null
  error: string | null
}

/** Optimizes one image into `out`, or only plans it when `dryRun` is set. */
export async function optimizeImage(
  engine: ImageEngine,
  source: string,
  name: string,
  settings: ImageSettings,
  out: string,
  dryRun: boolean,
): Promise<{ result: ImageResult; manifest: ManifestImage | null }> {
  const buf = new Uint8Array(readFileSync(source))
  const result: ImageResult = {
    source,
    name,
    bytes: buf.length,
    kind: null,
    role: null,
    mode: settings.mode,
    width: null,
    height: null,
    color: null,
    outputs: [],
    markup: null,
    sizes: null,
    error: null,
  }
  if (isHevcHeif(buf.subarray(0, HEIF_HEAD_BYTES))) {
    result.error =
      'HEIC photos can’t be read here. Export it as JPEG first (Photos: Export, or File > Export).'
    return { result, manifest: null }
  }
  let info
  try {
    info = probe(engine.vips, buf)
  } catch {
    result.error = 'Can’t read this image.'
    return { result, manifest: null }
  }
  const role: Role =
    settings.role !== 'auto' ? settings.role : info.kind === 'graphic' ? 'graphic' : 'content'
  Object.assign(result, {
    kind: info.kind,
    role,
    width: info.width,
    height: info.height,
    color: info.colour,
  })
  const specs = planVariants(info, { ...settings, role })
  const master = settings.mode === 'master'
  const fileName = (format: Format, width: number) =>
    outputName(name, format, master ? null : width)

  let outputs: {
    name: string
    format: Format
    width: number
    height: number
    bytes: Uint8Array | null
  }[]
  if (dryRun)
    outputs = specs.map((s) => {
      const width = Math.min(s.width, info.width)
      const height = Math.round((width * info.height) / info.width)
      return { name: fileName(s.format, width), format: s.format, width, height, bytes: null }
    })
  else {
    try {
      const encoded = await processImage(engine.vips, engine.avif, buf, specs, undefined, {
        parallel: true,
      })
      outputs = encoded.map((e) => ({
        name: fileName(e.spec.format, e.width),
        format: e.spec.format,
        width: e.width,
        height: e.height,
        bytes: e.bytes,
      }))
    } catch (e) {
      result.error = `Couldn’t optimize this image: ${e instanceof Error ? e.message : String(e)}`
      return { result, manifest: null }
    }
    writeOutputs(
      out,
      outputs.map((o) => ({ name: o.name, bytes: o.bytes! })),
      [source],
    )
  }
  result.outputs = outputs.map((o) => ({
    file: join(out, o.name),
    format: o.format,
    width: o.width,
    height: o.height,
    bytes: o.bytes?.length ?? null,
  }))
  const snippetOutputs = outputs.map(({ name, format, width, height }) => ({
    name,
    format,
    width,
    height,
  }))
  const { path, markup } = settings
  if (master) result.markup = imgMarkup(role, snippetOutputs[0], { path, markup })
  else {
    result.sizes = SIZES[role]
    result.markup = pictureMarkup(role, snippetOutputs, {
      path,
      markup,
      background: settings.placeholder ? info.colour : null,
    })
  }
  const manifest: ManifestImage | null = dryRun
    ? null
    : {
        name,
        role,
        mode: settings.mode,
        source: {
          file: basename(source),
          width: info.width,
          height: info.height,
          bytes: buf.length,
        },
        color: info.colour,
        ...(!master && {
          sizes: SIZES[role],
          html: pictureMarkup(role, snippetOutputs, {
            path,
            background: settings.placeholder ? info.colour : null,
          }),
        }),
        outputs: outputs.map((o) => ({
          file: o.name,
          format: o.format,
          width: o.width,
          height: o.height,
          bytes: o.bytes!.length,
        })),
      }
  return { result, manifest }
}
