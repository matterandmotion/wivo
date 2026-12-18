// The commands end to end, in-process, on a scratch website project. Test videos come from the
// native ffmpeg (test/fixtures.ts); test images are drawn with libvips.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadImageEngine } from '../src/images/engine.js'
import { main } from '../src/main.js'
import { ENCODE_THREADS } from '../src/videos/args.js'
import { loadVideoEngine } from '../src/videos/engine.js'
import { readMp4 } from '../src/videos/mp4.js'
import { planEncode } from '../src/videos/plan.js'
import { fixture } from './fixtures.js'

let site: string
const media = () => join(site, 'media')

/** Runs a command; returns its exit code, stdout, stderr and parsed JSON (when --json). */
async function wivo(...argv: string[]) {
  let out = ''
  let err = ''
  const code = await main(argv, { out: (t) => (out += t), err: (t) => (err += t), tty: false })
  const json = argv.includes('--json') && code !== 2 ? JSON.parse(out) : null
  return { code, out, err, json }
}

beforeAll(async () => {
  site = mkdtempSync(join(tmpdir(), 'wivo-site-'))
  mkdirSync(join(site, 'media'))
  mkdirSync(join(site, 'public'))
  const { vips } = await loadImageEngine()
  // A photo: gradients with grain, so it has many colours.
  const xy = vips.Image.xyz(2400, 1600)
  const gx = xy.extractBand(0).multiply(255 / 2400)
  const gy = xy.extractBand(1).multiply(255 / 1600)
  const grain = vips.Image.gaussnoise(2400, 1600, { sigma: 10, mean: 0 })
  const photo = gx
    .add(grain)
    .bandjoin([gy.add(grain), gx.add(gy).multiply(0.5).add(grain)])
    .cast('uchar')
    .copy({ interpretation: 'srgb' })
  writeFileSync(
    join(media(), 'Team Photo (Final).jpg'),
    photo.writeToBuffer('.jpg', { Q: 95 }) as Uint8Array,
  )
  // A graphic: two flat colours.
  const logo = vips.Image.black(1200, 400, { bands: 3 }).add([20, 60, 140]).cast('uchar')
  writeFileSync(join(media(), 'logo.png'), logo.writeToBuffer('.png') as Uint8Array)
  copyFileSync(fixture('hd.mp4'), join(media(), 'reel.mp4'))
  copyFileSync(fixture('small.mp4'), join(media(), 'talk.mp4'))
})

describe('check', () => {
  it('says wivo is ready', async () => {
    const { code, out } = await wivo('check')
    expect(code).toBe(0)
    expect(out).toMatch(/^ok {3}Images: libvips/m)
    expect(out).toMatch(/^ok {3}Videos: ffmpeg-lite 0\.1\.0/m)
    expect(out).toMatch(/Ready\.\n$/)
  })
})

describe('info', () => {
  it('describes images and videos', async () => {
    const { code, json } = await wivo('info', media(), '--json')
    expect(code).toBe(0)
    expect(json.files.map((f: { type: string; kind?: string }) => [f.type, f.kind])).toEqual([
      ['image', 'graphic'],
      ['video', undefined],
      ['video', undefined],
      ['image', 'photo'],
    ])
    expect(json.files[1]).toMatchObject({
      width: 1920,
      height: 1080,
      duration: 2,
      fps: 30,
      audio: true,
    })
  })
})

describe('images', () => {
  it('makes responsive sets: photos as AVIF and JPEG, graphics as WebP and PNG', async () => {
    const out = join(site, 'public', 'images')
    const { code, json, err } = await wivo('images', media(), '--out', out, '--json')
    expect(code).toBe(0)
    expect(err).toContain('[1/2] ')
    expect(json).toMatchObject({
      out: expect.stringMatching(/public\/images$/),
      path: '/images/',
      failed: 0,
    })
    const [logo, photo] = json.results
    expect(photo).toMatchObject({
      name: 'team-photo-final',
      kind: 'photo',
      role: 'content',
      width: 2400,
    })
    expect(
      photo.outputs.map((o: { format: string; width: number }) => `${o.format} ${o.width}`),
    ).toEqual([
      'avif 400',
      'jpeg 400',
      'avif 800',
      'jpeg 800',
      'avif 1200',
      'jpeg 1200',
      'avif 1600',
      'jpeg 1600',
    ])
    expect(photo.markup).toContain('srcset="/images/team-photo-final-400w.avif 400w')
    expect(logo).toMatchObject({ kind: 'graphic', role: 'graphic' })
    expect(logo.outputs.map((o: { file: string }) => o.file.split('/').pop())).toEqual([
      'logo-800w.webp',
      'logo-800w.png',
      'logo-1200w.webp',
      'logo-1200w.png',
    ])
    for (const o of [...photo.outputs, ...logo.outputs])
      expect(readFileSync(o.file).length).toBe(o.bytes)
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
    expect(manifest.generator).toBe('wivo')
    expect(manifest.images.map((i: { name: string }) => i.name)).toEqual([
      'logo',
      'team-photo-final',
    ])
  })

  it('makes a master: one JPEG, no wider than the maximum, with <img> markup', async () => {
    const out = join(site, 'public', 'masters')
    const { code, json } = await wivo(
      'images',
      join(media(), 'Team Photo (Final).jpg'),
      '--out',
      out,
      '--mode',
      'master',
      '--role',
      'hero',
      '--markup',
      'jsx',
      '--json',
    )
    expect(code).toBe(0)
    expect(json.results[0].outputs).toEqual([
      expect.objectContaining({ format: 'jpeg', width: 2400, height: 1600 }),
    ])
    expect(json.results[0].markup).toBe(
      '<img src="/masters/team-photo-final.jpg" width={2400} height={1600} alt="" fetchPriority="high" decoding="async" />',
    )
  })

  it('limits a tall photo on its longest side, and still takes --master-width', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wivo-tall-'))
    const { vips } = await loadImageEngine()
    const portrait = vips.Image.gaussnoise(3000, 4000, { sigma: 30, mean: 128 }).cast('uchar')
    writeFileSync(join(dir, 'portrait.jpg'), portrait.writeToBuffer('.jpg') as Uint8Array)
    const master = (...flags: string[]) =>
      wivo(
        'images',
        dir,
        '--out',
        join(dir, 'out'),
        '--mode',
        'master',
        '--dry-run',
        '--json',
        ...flags,
      )

    const { json } = await master()
    expect(json.results[0].outputs).toEqual([
      expect.objectContaining({ format: 'jpeg', width: 1920, height: 2560 }),
    ])
    const sized = await master('--master-size', '1920')
    expect(sized.json.results[0].outputs[0]).toMatchObject({ width: 1440, height: 1920 })
    expect(sized.err).not.toMatch(/master-width/)
    const old = await master('--master-width', '1920')
    expect(old.json.results[0].outputs[0]).toMatchObject({ width: 1440, height: 1920 })
    expect(old.err).toMatch(/--master-width is now --master-size/)
  })

  it('plans without writing in a dry run', async () => {
    const out = join(site, 'public', 'dry')
    const {
      code,
      json,
      out: text,
    } = await wivo('images', media(), '--out', out, '--dry-run', '--json')
    expect(code).toBe(0)
    expect(json.dryRun).toBe(true)
    expect(json.results[1].outputs[0]).toMatchObject({ width: 400, height: 267, bytes: null })
    expect(existsSync(out)).toBe(false)
    expect(text).not.toBe('')
  })

  it('never replaces an original', async () => {
    const dir = join(site, 'public', 'own')
    mkdirSync(dir, { recursive: true })
    copyFileSync(join(media(), 'Team Photo (Final).jpg'), join(dir, 'team.jpg'))
    const before = readFileSync(join(dir, 'team.jpg'))
    const { code, err } = await wivo(
      'images',
      join(dir, 'team.jpg'),
      '--out',
      dir,
      '--mode',
      'master',
    )
    expect(code).toBe(2)
    expect(err).toMatch(/could replace the original .*team\.jpg/)
    expect(readFileSync(join(dir, 'team.jpg'))).toEqual(before)
  })

  it('explains files it can’t read', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wivo-bad-'))
    writeFileSync(join(dir, 'broken.jpg'), 'not an image')
    // The start of an iPhone HEIC: an ftyp box with the heic brand.
    writeFileSync(
      join(dir, 'photo.heic'),
      Buffer.from('000000186674797068656963000000006d69663168656963', 'hex'),
    )
    const { code, json } = await wivo('images', dir, '--out', join(dir, 'out'), '--json')
    expect(code).toBe(1)
    expect(json.results.map((r: { error: string }) => r.error)).toEqual([
      'Can’t read this image.',
      'HEIC photos can’t be read here. Export it as JPEG first (Photos: Export, or File > Export).',
    ])
  })
})

describe('videos', () => {
  it('makes a Background MP4 and poster, byte-identical to the engine on its own', async () => {
    const out = join(site, 'public', 'videos')
    const { code, json, err } = await wivo(
      'videos',
      join(media(), 'reel.mp4'),
      '--out',
      out,
      '--json',
    )
    expect(code).toBe(0)
    expect(err).toMatch(/reel\.mp4 \d+%/)
    const [r] = json.results
    expect(r).toMatchObject({
      name: 'reel',
      use: 'background',
      plan: { width: 1280, height: 720, fps: 30, crf: 28, audio: null },
      video: { codec: 'avc1.64001f', width: 1280, height: 720, fps: 30, audio: false },
      poster: { width: 1280, height: 720 },
      error: null,
    })
    expect(r.markup.body).toContain('<source src="/videos/reel.mp4" type="video/mp4">')

    const mp4 = readFileSync(join(out, 'reel.mp4'))
    expect(readMp4(mp4)).toMatchObject({ faststart: true, hasLocation: false })
    const { vips } = await loadImageEngine()
    const poster = vips.Image.newFromBuffer(readFileSync(join(out, 'reel-poster.jpg')))
    expect([poster.width, poster.height, poster.getString('vips-loader')]).toEqual([
      1280,
      720,
      'jpegload_buffer',
    ])

    // Reading from disk gives the same bytes as the video optimizer's path (file in memory).
    const runner = await loadVideoEngine()
    runner.core.FS.writeFile('/out/reel-copy.mp4', readFileSync(join(media(), 'reel.mp4')))
    const plan = planEncode(runner.probe('/out/reel-copy.mp4'), {
      use: 'background',
      quality: 'balanced',
    })
    expect(runner.encode('/out/reel-copy.mp4', plan, ENCODE_THREADS)).toEqual(new Uint8Array(mp4))
    runner.core.FS.unlink('/out/reel-copy.mp4')

    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
    expect(manifest.videos[0]).toMatchObject({ name: 'reel', poster: { file: 'reel-poster.jpg' } })
  })

  it('keeps the sound for Content, mixed down to stereo, with controls in the markup', async () => {
    const out = join(site, 'public', 'talks')
    const { code, json } = await wivo(
      'videos',
      join(media(), 'talk.mp4'),
      '--out',
      out,
      '--use',
      'content',
      '--markup',
      'jsx',
      '--json',
    )
    expect(code).toBe(0)
    expect(json.results[0]).toMatchObject({
      plan: { width: 854, height: 480, audio: 'AAC 128 kbit/s stereo' },
      video: { audio: true },
    })
    expect(json.results[0].markup.body).toMatch(/^<video controls playsInline preload="metadata"/)
    expect(readdirSync(out).sort()).toEqual(['manifest.json', 'talk-poster.jpg', 'talk.mp4'])
  })

  it('explains files it can’t read, and carries on with the rest', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wivo-bad-'))
    copyFileSync(fixture('garbage.mp4'), join(dir, 'a-garbage.mp4'))
    copyFileSync(fixture('av1.mp4'), join(dir, 'b-av1.mp4'))
    copyFileSync(fixture('base.mp4'), join(dir, 'c-fine.mp4'))
    const { code, json } = await wivo('videos', dir, '--out', join(dir, 'out'), '--json')
    expect(code).toBe(1)
    expect(json.results.map((r: { error: string | null }) => r.error)).toEqual([
      'Can’t read this file.',
      'This video uses AV1, which this tool can’t read. Export it as H.264 or HEVC first.',
      null,
    ])
    expect(json.failed).toBe(2)
  })
})

describe('usage', () => {
  it('says what’s wrong with the command', async () => {
    expect((await wivo('images', media())).err).toMatch(/--out/)
    expect((await wivo('videos', media(), '--out', 'x', '--use', 'loop')).err).toMatch(
      /--use must be one of: background, hero, content/,
    )
    expect((await wivo('images', media(), '--out', 'x', '--size', '3')).code).toBe(2)
    expect((await wivo('optimize')).code).toBe(2)
    expect((await wivo('--help')).out).toMatch(
      /^wivo \d+\.\d+\.\d+: website image and video optimization/,
    )
  })
})
