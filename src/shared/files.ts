import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { MANIFEST, mergeManifest, type ManifestImage, type ManifestVideo } from './manifest.js'
import { slugify } from './naming.js'

/** Files wivo reads as images. GIF gives its first frame. */
export const IMAGE_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'avif',
  'gif',
  'tif',
  'tiff',
  'heic',
  'heif',
]
/** Files wivo reads as videos. */
export const VIDEO_EXTENSIONS = [
  'mp4',
  'm4v',
  'mov',
  'webm',
  'mkv',
  'avi',
  'mts',
  'm2ts',
  'ts',
  '3gp',
  'flv',
]

const ext = (path: string) => extname(path).slice(1).toLowerCase()

export class UsageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UsageError'
  }
}

/**
 * The files to work on: each file as given, and every file with one of `extensions` inside
 * each folder (recursively, in name order). The output folder is skipped, so running again
 * over a folder never picks up wivo's own outputs.
 */
export function collectInputs(paths: string[], extensions: string[], out?: string): string[] {
  const skip = out === undefined ? null : resolve(out)
  const found: string[] = []
  const walk = (dir: string) => {
    if (resolve(dir) === skip) return
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const path = join(dir, e.name)
      if (e.isDirectory()) walk(path)
      else if (e.isFile() && extensions.includes(ext(e.name))) found.push(path)
    }
  }
  for (const path of paths) {
    if (!existsSync(path)) throw new UsageError(`Not found: ${path}`)
    if (statSync(path).isDirectory()) walk(path)
    else found.push(path)
  }
  return [...new Set(found)]
}

/**
 * The URL path a folder is served at, for the markup: the part after the nearest `public` or
 * `static` folder (Next.js, Vite, Astro, Nuxt use `public/`; SvelteKit and Hugo `static/`).
 * `public/images` gives `/images/`. Null when the folder isn't inside either.
 */
export function servedPath(out: string): string | null {
  const parts = resolve(out).split(sep)
  for (let i = parts.length - 1; i >= 0; i--)
    if (parts[i] === 'public' || parts[i] === 'static') {
      const rest = parts.slice(i + 1).filter(Boolean)
      return `/${rest.map(encodeURIComponent).join('/')}${rest.length ? '/' : ''}`
    }
  return null
}

export interface OutputFile {
  /** File name inside the output folder. */
  name: string
  bytes: Uint8Array
}

/**
 * Writes files into `out`, creating it if needed, after checking none would replace one of the
 * `sources`. Each file is written under a temporary name and renamed, so a stopped run never
 * leaves half a file. Existing files with the same names are replaced.
 */
export function writeOutputs(out: string, files: OutputFile[], sources: string[]): string[] {
  const originals = new Set(sources.map((s) => key(resolve(s))))
  for (const f of files)
    if (originals.has(key(resolve(out, f.name))))
      throw new UsageError(
        `Writing ${f.name} would replace the original ${join(out, f.name)}. Choose another --out folder, or move the originals out of it first.`,
      )
  mkdirSync(out, { recursive: true })
  return files.map((f) => {
    const path = join(out, f.name)
    const partial = join(dirname(path), `.${basename(path)}.partial`)
    writeFileSync(partial, f.bytes)
    renameSync(partial, path)
    return path
  })
}

/**
 * Inputs that an output could replace: files directly in the output folder with a name some
 * input's outputs would have (`team.jpg` from `team.jpg` as a master, `team-800w.jpg` from
 * `team.jpg` as a responsive set, `reel-poster.jpg`, …). Checked before any work, so a run never
 * stops half-way. Case is ignored, as on macOS and Windows.
 */
export function clashes(
  inputs: string[],
  out: string,
  kind: 'images' | 'videos',
  master = false,
): string[] {
  const dir = key(resolve(out))
  const outputs = inputs.map((input) => {
    const slug = slugify(basename(input))
    return kind === 'videos'
      ? new RegExp(`^${slug}(\\.mp4|-poster\\.jpg)$`)
      : new RegExp(`^${slug}${master ? '' : '-\\d+w'}\\.(avif|jpg|webp|png)$`)
  })
  return inputs.filter(
    (input) =>
      key(dirname(resolve(input))) === dir &&
      outputs.some((names) => names.test(basename(input).toLowerCase())),
  )
}

/** macOS and Windows file systems usually ignore case, so `Hero.JPG` and `hero.jpg` clash. */
const key = (path: string) => (process.platform === 'linux' ? path : path.toLowerCase())

/**
 * Adds entries to `out/manifest.json`. Returns false, leaving the file alone, when a
 * manifest.json there wasn't written by wivo (e.g. a web app manifest).
 */
export function updateManifest(
  out: string,
  add: { images?: ManifestImage[]; videos?: ManifestVideo[] },
): boolean {
  const path = join(out, MANIFEST)
  const existing = existsSync(path) ? readFileSync(path, 'utf8') : null
  const text = mergeManifest(existing, add)
  if (text === null) return false
  writeOutputs(out, [{ name: MANIFEST, bytes: new TextEncoder().encode(text) }], [])
  return true
}

/** The path relative to the working directory, with forward slashes, for messages. */
export function shown(path: string): string {
  const rel = relative(process.cwd(), path)
  return (rel && !rel.startsWith('..') ? rel : path).split(sep).join('/')
}
