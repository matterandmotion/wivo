import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { loadImageEngine, type ImageEngine } from './images/engine.js'
import type { Mode, QualityLevel, Role } from './images/plan.js'
import { optimizeImage, type ImageResult, type ImageSettings } from './images/run.js'
import type { Markup } from './images/snippet.js'
import { probe as probeImage } from './images/vips-pipeline.js'
import {
  clashes,
  collectInputs,
  IMAGE_EXTENSIONS,
  servedPath,
  shown,
  updateManifest,
  UsageError,
  VIDEO_EXTENSIONS,
} from './shared/files.js'
import { formatBytes, formatDuration } from './shared/format.js'
import type { ManifestImage, ManifestVideo } from './shared/manifest.js'
import { slugify, uniqueBase } from './shared/naming.js'
import { CORE_VERSION, loadVideoEngine, withDiskFile } from './videos/engine.js'
import { EngineError } from './videos/errors.js'
import { codecName, failureMessage } from './videos/messages.js'
import { readMp4 } from './videos/mp4.js'
import type { Quality, Sound, Use } from './videos/plan.js'
import { optimizeVideo, type VideoResult } from './videos/run.js'

const require = createRequire(import.meta.url)
export const VERSION: string = require('../package.json').version

/** Where output goes: tests pass collectors, the CLI passes process.stdout and stderr. */
export interface Io {
  out: (text: string) => void
  err: (text: string) => void
  /** Whether `err` is a terminal (progress then updates in place). */
  tty: boolean
}

const HELP = `wivo ${VERSION}: website image and video optimization

Usage:
  wivo check                                 Check that wivo works here
  wivo info <files|folders...>               Describe images and videos
  wivo images <files|folders...> --out <folder> [options]
  wivo videos <files|folders...> --out <folder> [options]

Images:
  --mode responsive|master    responsive: several widths and formats plus <picture> markup
                              (default). master: one high-quality file, for a CMS or a
                              framework that makes its own sizes (next/image, astro:assets).
  --role auto|hero|content|card|graphic
                              Widths and sizes (default auto: Graphic for logos,
                              screenshots and flat illustrations, Content for photos)
  --quality lower|balanced|higher            (default balanced)
  --master-size 1920|2560|3840
                              Largest size of a master: the longest side of a photo,
                              the width of a graphic (default 2560)
  --placeholder               The average colour as the <img> background while it loads

Videos:
  --use background|hero|content
                              background (default): 720p, 30 fps, no sound, loops.
                              hero: 1080p, 30 fps, no sound. content: 1080p, up to 60 fps,
                              sound, controls.
  --quality lower|balanced|higher            (default balanced)
  --sound keep|remove         Hero and content only (default: content keeps it)

Both:
  --out <folder>              Where the files go, e.g. public/images
  --path <url path>           The folder's URL path in the markup (default: worked out
                              from a public/ or static/ folder, e.g. /images/)
  --markup html|jsx           html also suits Astro, Svelte and Vue (default html)
  --dry-run                   Show what would be made, without making it
  --json                      Print the results as JSON

Outputs are named after the source (IMG 4821.JPG → img-4821-*), replace files of the same
name, and are listed in the folder's manifest.json. Originals are never changed.
`

const COMMON = {
  out: { type: 'string', short: 'o' },
  path: { type: 'string' },
  markup: { type: 'string' },
  'dry-run': { type: 'boolean' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const

function choice<T extends string>(
  name: string,
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined) return fallback
  if (!allowed.includes(value as T))
    throw new UsageError(`--${name} must be one of: ${allowed.join(', ')}`)
  return value as T
}

/** Runs one command. Returns the exit code: 0 done, 1 something failed, 2 a usage error. */
export async function main(argv: string[], io: Io): Promise<number> {
  const [command, ...rest] = argv
  try {
    switch (command) {
      case 'check':
        return await check(rest, io)
      case 'info':
        return await info(rest, io)
      case 'images':
        return await images(rest, io)
      case 'videos':
        return await videos(rest, io)
      case '--version':
      case '-v':
        io.out(`${VERSION}\n`)
        return 0
      case undefined:
      case 'help':
      case '--help':
      case '-h':
        io.out(HELP)
        return 0
      default:
        throw new UsageError(`Unknown command: ${command}. Run wivo --help.`)
    }
  } catch (e) {
    if (e instanceof UsageError || (e instanceof TypeError && 'code' in e)) {
      io.err(`wivo: ${e.message}\n`)
      return 2
    }
    throw e
  }
}

// ---------- check ----------

async function check(argv: string[], io: Io): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { json: { type: 'boolean' } } })
  const results: { name: string; ok: boolean; detail: string }[] = []
  const major = Number(process.versions.node.split('.')[0])
  results.push({
    name: 'Node',
    ok: major >= 22,
    detail:
      major >= 22 ? process.versions.node : `${process.versions.node}; wivo needs 22 or later`,
  })
  let engine: ImageEngine | undefined
  try {
    engine = await loadImageEngine()
    const { vips } = engine
    const im = vips.Image.black(64, 64, { bands: 3 }).add([40, 120, 200]).cast('uchar')
    const png = im.writeToBuffer('.png') as Uint8Array
    im.delete()
    await engine.avif(
      { data: new Uint8ClampedArray(64 * 64 * 4).fill(128), width: 64, height: 64 },
      50,
    )
    results.push({ name: 'Images', ok: true, detail: `libvips ${engine.version}, AVIF encoder` })
    try {
      const runner = await loadVideoEngine()
      const { FS } = runner.core
      if (!FS.analyzePath('/work').exists) FS.mkdir('/work')
      FS.writeFile('/work/check.png', png)
      const ret = runner.core.exec(
        ...['-hide_banner', '-loglevel', 'error', '-threads', '1', '-filter_threads', '1'],
        ...['-loop', '1', '-framerate', '30', '-t', '1', '-i', '/work/check.png'],
        ...['-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2'],
        ...['-f', 'mp4', '/work/check.mp4'],
      )
      runner.core.reset()
      const mp4 = FS.analyzePath('/work/check.mp4').exists ? FS.readFile('/work/check.mp4') : null
      for (const f of ['/work/check.png', '/work/check.mp4'])
        if (FS.analyzePath(f).exists) FS.unlink(f)
      const ok = ret === 0 && !!mp4 && readMp4(mp4).tracks.length === 1
      results.push({
        name: 'Videos',
        ok,
        detail: ok ? `ffmpeg-lite ${CORE_VERSION} (FFmpeg 5.1 and x264)` : 'a test encode failed',
      })
    } catch (e) {
      results.push({
        name: 'Videos',
        ok: false,
        detail: String(e instanceof Error ? e.message : e),
      })
    }
  } catch (e) {
    results.push({ name: 'Images', ok: false, detail: String(e instanceof Error ? e.message : e) })
  }
  const ok = results.every((r) => r.ok) && results.length === 3
  if (values.json)
    io.out(
      JSON.stringify({ generator: 'wivo', version: VERSION, ok, checks: results }, null, 2) + '\n',
    )
  else {
    io.out(`wivo ${VERSION}\n`)
    for (const r of results) io.out(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}: ${r.detail}\n`)
    io.out(ok ? 'Ready.\n' : 'Not ready: see above.\n')
  }
  return ok ? 0 : 1
}

// ---------- info ----------

async function info(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { json: { type: 'boolean' } },
  })
  if (!positionals.length) throw new UsageError('Name at least one file or folder.')
  const files = collectInputs(positionals, [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS])
  const items: Record<string, unknown>[] = []
  let failed = 0
  for (const file of files) {
    const isImage = IMAGE_EXTENSIONS.includes(file.split('.').pop()!.toLowerCase())
    try {
      if (isImage) {
        const { vips } = await loadImageEngine()
        const buf = new Uint8Array(readFileSync(file))
        const i = probeImage(vips, buf)
        items.push({
          file: shown(file),
          type: 'image',
          width: i.width,
          height: i.height,
          kind: i.kind,
          transparent: i.hasAlpha,
          bytes: buf.length,
        })
      } else {
        const runner = await loadVideoEngine()
        const s = withDiskFile(runner, file, (input) => runner.probe(input))
        items.push({
          file: shown(file),
          type: 'video',
          width: s.video.width,
          height: s.video.height,
          duration: Math.round(s.duration * 1000) / 1000,
          fps: Math.round((s.video.fps[0] / s.video.fps[1]) * 1000) / 1000,
          codec: s.video.codec,
          hdr: s.video.colour.hdr,
          audio: !!s.audio,
          bytes: s.bytes,
        })
      }
    } catch (e) {
      failed++
      items.push({
        file: shown(file),
        error:
          e instanceof EngineError
            ? failureMessage(e.kind)
            : isImage
              ? 'Can’t read this image.'
              : 'Can’t read this file.',
      })
    }
  }
  if (values.json)
    io.out(JSON.stringify({ generator: 'wivo', version: VERSION, files: items }, null, 2) + '\n')
  else
    for (const i of items) {
      if (i.error) io.out(`${i.file}: ${i.error}\n`)
      else if (i.type === 'image')
        io.out(
          `${i.file}: image, ${i.width} × ${i.height}, ${i.kind}${i.transparent ? ', transparent' : ''}, ${formatBytes(i.bytes as number)}\n`,
        )
      else
        io.out(
          `${i.file}: video, ${i.width} × ${i.height}, ${formatDuration(i.duration as number)}, ${i.fps} fps, ${codecName(i.codec as string)}${i.hdr ? ' HDR' : ''}, ${i.audio ? 'sound' : 'no sound'}, ${formatBytes(i.bytes as number)}\n`,
        )
    }
  return failed ? 1 : 0
}

// ---------- images and videos ----------

interface Common {
  inputs: string[]
  out: string
  path: string
  /** Set when the path was guessed, not given or worked out from public/ or static/. */
  pathGuessed: boolean
  markup: Markup
  dryRun: boolean
  json: boolean
}

function common(
  values: Record<string, unknown>,
  positionals: string[],
  fallbackPath: string,
): Common {
  if (!positionals.length) throw new UsageError('Name at least one file or folder.')
  if (typeof values.out !== 'string' || !values.out)
    throw new UsageError('Say where the files go with --out, e.g. --out public/images.')
  const served = servedPath(values.out)
  return {
    inputs: positionals,
    out: resolve(values.out),
    path: typeof values.path === 'string' ? values.path : (served ?? fallbackPath),
    pathGuessed: typeof values.path !== 'string' && served === null,
    markup: choice('markup', values.markup, ['html', 'jsx'] as const, 'html'),
    dryRun: !!values['dry-run'],
    json: !!values.json,
  }
}

/** Images optimized at once. */
const IMAGES_AT_ONCE = 3

function refuseClashes(files: string[], out: string, kind: 'images' | 'videos', master = false) {
  const clash = clashes(files, out, kind, master)
  if (clash.length)
    throw new UsageError(
      `Outputs could replace the original ${clash.map(shown).join(', ')}. Choose another --out folder, or move the originals out of it first.`,
    )
}

const QUALITY: Record<string, QualityLevel> = {
  lower: 'small',
  balanced: 'balanced',
  higher: 'high',
}

async function images(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ...COMMON,
      mode: { type: 'string' },
      role: { type: 'string' },
      quality: { type: 'string' },
      'master-size': { type: 'string' },
      // wivo 0.1's name, from when it limited only the width.
      'master-width': { type: 'string' },
      placeholder: { type: 'boolean' },
    },
  })
  if (values.help) return (io.out(HELP), 0)
  const c = common(values, positionals, '/images/')
  const oldName = values['master-size'] === undefined && values['master-width'] !== undefined
  if (oldName) io.err('Note: --master-width is now --master-size.\n')
  const settings: ImageSettings = {
    mode: choice('mode', values.mode, ['responsive', 'master'] as const, 'responsive') as Mode,
    role: choice(
      'role',
      values.role,
      ['auto', 'hero', 'content', 'card', 'graphic'] as const,
      'auto',
    ) as Role | 'auto',
    quality:
      QUALITY[
        choice('quality', values.quality, ['lower', 'balanced', 'higher'] as const, 'balanced')
      ],
    masterWidth: Number(
      choice(
        oldName ? 'master-width' : 'master-size',
        oldName ? values['master-width'] : values['master-size'],
        ['1920', '2560', '3840'] as const,
        '2560',
      ),
    ),
    path: c.path,
    markup: c.markup,
    placeholder: !!values.placeholder,
  }
  const files = collectInputs(c.inputs, IMAGE_EXTENSIONS, c.out)
  if (!files.length) throw new UsageError('No images found (JPEG, PNG, WebP, AVIF, GIF, TIFF).')
  refuseClashes(files, c.out, 'images', settings.mode === 'master')
  const engine = await loadImageEngine()
  const taken = new Set<string>()
  const names = files.map((file) => uniqueBase(slugify(basename(file)), taken))
  const results: ImageResult[] = []
  const entries: ManifestImage[] = []
  // A few images at a time keep the AVIF encoders busy; results stay in file order.
  let started = 0
  const worker = async () => {
    while (started < files.length) {
      const i = started++
      io.err(`[${i + 1}/${files.length}] ${shown(files[i])}\n`)
      const { result, manifest } = await optimizeImage(
        engine,
        files[i],
        names[i],
        settings,
        c.out,
        c.dryRun,
      )
      results[i] = result
      if (manifest) entries[i] = manifest
    }
  }
  await Promise.all(Array.from({ length: Math.min(IMAGES_AT_ONCE, files.length) }, worker))
  const done = entries.filter(Boolean)
  const manifest = done.length ? updateManifest(c.out, { images: done }) : null
  report(io, c, 'images', results, manifest)
  return results.some((r) => r.error) ? 1 : 0
}

async function videos(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ...COMMON,
      use: { type: 'string' },
      quality: { type: 'string' },
      sound: { type: 'string' },
    },
  })
  if (values.help) return (io.out(HELP), 0)
  const c = common(values, positionals, '/videos/')
  const use = choice(
    'use',
    values.use,
    ['background', 'hero', 'content'] as const,
    'background',
  ) as Use
  const quality = choice(
    'quality',
    values.quality,
    ['lower', 'balanced', 'higher'] as const,
    'balanced',
  ) as Quality
  const sound =
    values.sound === undefined
      ? undefined
      : (choice('sound', values.sound, ['keep', 'remove'] as const, 'keep') as Sound)
  const files = collectInputs(c.inputs, VIDEO_EXTENSIONS, c.out)
  if (!files.length) throw new UsageError('No videos found (MP4, MOV, WebM, MKV, AVI, MTS, …).')
  refuseClashes(files, c.out, 'videos')
  const [runner, images] = await Promise.all([loadVideoEngine(), loadImageEngine()])
  const taken = new Set<string>()
  const results: VideoResult[] = []
  const entries: ManifestVideo[] = []
  for (const [i, file] of files.entries()) {
    const label = `[${i + 1}/${files.length}] ${shown(file)}`
    io.err(`${label}\n`)
    let shownStep = 0
    const name = uniqueBase(slugify(basename(file)), taken)
    const { result, manifest } = optimizeVideo(
      runner,
      images,
      file,
      name,
      { use, quality, sound, path: c.path, markup: c.markup },
      c.out,
      c.dryRun,
      ({ ratio }) => {
        const percent = Math.floor(ratio * 100)
        if (io.tty) io.err(`\r${label} ${percent}%`)
        // Without a terminal (e.g. an agent's shell), a line every 25%.
        else if (percent >= shownStep + 25 && percent < 100) {
          shownStep = percent - (percent % 25)
          io.err(`${label} ${shownStep}%\n`)
        }
      },
    )
    if (io.tty && !c.dryRun) io.err('\n')
    results.push(result)
    if (manifest) entries.push(manifest)
  }
  const manifest = entries.length ? updateManifest(c.out, { videos: entries }) : null
  report(io, c, 'videos', results, manifest)
  return results.some((r) => r.error) ? 1 : 0
}

// ---------- reporting ----------

/** `87.3% smaller`, or `5.0% larger`. */
function change(before: number, after: number): string {
  const percent = (Math.abs(1 - after / before) * 100).toFixed(1)
  return after <= before ? `${percent}% smaller` : `${percent}% larger`
}

function report(
  io: Io,
  c: Common,
  command: 'images' | 'videos',
  results: (ImageResult | VideoResult)[],
  manifest: boolean | null,
) {
  const notes: string[] = []
  if (c.pathGuessed)
    notes.push(
      `The markup uses ${c.path}: the output folder isn't inside public/ or static/, so pass --path with the URL it's served at.`,
    )
  if (manifest === false)
    notes.push('manifest.json in the output folder wasn’t written by wivo, so it was left alone.')
  if (c.json) {
    const relative = (r: object) =>
      JSON.parse(
        JSON.stringify(r, (key, value) =>
          ['source', 'file'].includes(key) && typeof value === 'string' ? shown(value) : value,
        ),
      )
    io.out(
      JSON.stringify(
        {
          generator: 'wivo',
          version: VERSION,
          command,
          dryRun: c.dryRun,
          out: shown(c.out),
          path: c.path,
          manifest: manifest === null ? null : manifest ? 'updated' : 'left alone',
          results: results.map(relative),
          failed: results.filter((r) => r.error).length,
          notes,
        },
        null,
        2,
      ) + '\n',
    )
    return
  }
  const lines: string[] = []
  for (const r of results) {
    lines.push('')
    if (command === 'images') {
      const i = r as ImageResult
      lines.push(
        `${shown(i.source)}${i.kind ? ` (${i.width} × ${i.height}, ${i.kind}): ${i.role}, ${i.mode}` : ''}`,
      )
      if (i.error) {
        lines.push(`  ${i.error}`)
        continue
      }
      for (const o of i.outputs)
        lines.push(
          `  ${shown(o.file)}  ${o.width} × ${o.height}${o.bytes === null ? '' : `  ${formatBytes(o.bytes)}`}`,
        )
      const total = i.outputs.reduce((s, o) => s + (o.bytes ?? 0), 0)
      if (!c.dryRun)
        lines.push(
          `  ${i.outputs.length} ${i.outputs.length === 1 ? 'file' : 'files'}, ${formatBytes(total)} in all, from a ${formatBytes(i.bytes)} original`,
        )
      if (i.markup) lines.push('', i.markup)
    } else {
      const v = r as VideoResult
      const s = v.info
      lines.push(
        `${shown(v.source)}${s ? ` (${s.width} × ${s.height}, ${formatDuration(s.duration)}, ${s.fps} fps, ${codecName(s.codec)}${s.hdr ? ' HDR' : ''}, ${formatBytes(s.bytes)}): ${v.use}` : ''}`,
      )
      if (v.error) {
        lines.push(`  ${v.error}`)
        continue
      }
      const p = v.plan!
      if (c.dryRun)
        lines.push(
          `  Makes ${p.width} × ${p.height}, ${p.fps} fps, H.264 at CRF ${p.crf}, ${p.audio ?? 'no sound'}, and a poster`,
        )
      else {
        lines.push(
          `  ${shown(v.video!.file)}  ${p.width} × ${p.height}, ${p.fps} fps, ${p.audio ?? 'no sound'}  ${formatBytes(v.video!.bytes)}`,
        )
        lines.push(`  ${shown(v.poster!.file)}  ${formatBytes(v.poster!.bytes)}`)
        lines.push(
          `  ${formatBytes(s!.bytes)} → ${formatBytes(v.video!.bytes)}, ${change(s!.bytes, v.video!.bytes)}, in ${formatDuration(v.seconds!)}`,
        )
      }
      for (const w of v.warnings) lines.push(`  ${w}`)
      if (v.markup) {
        if (v.markup.head) lines.push('', 'In <head>:', v.markup.head)
        lines.push('', v.markup.body)
        for (const n of v.markup.notes) lines.push(`Note: ${n}`)
      }
    }
  }
  const failed = results.filter((r) => r.error).length
  lines.push('')
  if (c.dryRun) lines.push('Dry run: nothing was written.')
  else {
    lines.push(
      `${results.length - failed} of ${results.length} done${failed ? `, ${failed} failed` : ''}.`,
    )
    if (manifest) lines.push(`${shown(c.out)}/manifest.json updated.`)
  }
  for (const n of notes) lines.push(n)
  io.out(lines.join('\n').replace(/^\n/, '') + '\n')
}
