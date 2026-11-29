// The built CLI (dist/cli.js) as its own process, with nothing installed but Node: the inputs
// are made by wivo's own engines, not the native ffmpeg. CI runs this on Linux, macOS and
// Windows. Run `pnpm build` first.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadImageEngine } from '../src/images/engine.js'
import { loadVideoEngine } from '../src/videos/engine.js'

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url))
let site: string

const wivo = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { cwd: site, encoding: 'utf8' })

beforeAll(async () => {
  expect(existsSync(cli), 'run pnpm build first').toBe(true)
  site = mkdtempSync(join(tmpdir(), 'wivo-smoke-'))
  mkdirSync(join(site, 'media'))
  const { vips } = await loadImageEngine()
  const xy = vips.Image.xyz(1600, 900)
  const grain = vips.Image.gaussnoise(1600, 900, { sigma: 10, mean: 0 })
  const photo = xy
    .extractBand(0)
    .multiply(255 / 1600)
    .add(grain)
    .bandjoin([
      xy
        .extractBand(1)
        .multiply(255 / 900)
        .add(grain),
      grain.add(128),
    ])
    .cast('uchar')
    .copy({ interpretation: 'srgb' })
  const jpeg = photo.writeToBuffer('.jpg', { Q: 92 }) as Uint8Array
  writeFileSync(join(site, 'media', 'photo.jpg'), jpeg)
  // A 2-second clip of that photo, made by ffmpeg-lite itself.
  const runner = await loadVideoEngine()
  const { FS } = runner.core
  FS.writeFile('/out/frame.jpg', jpeg)
  const ret = runner.core.exec(
    ...['-hide_banner', '-loglevel', 'error', '-threads', '1', '-filter_threads', '1'],
    ...['-loop', '1', '-framerate', '30', '-t', '2', '-i', '/out/frame.jpg'],
    ...['-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2'],
    ...['-f', 'mp4', '/out/clip.mp4'],
  )
  runner.core.reset()
  expect(ret).toBe(0)
  writeFileSync(join(site, 'media', 'clip.mp4'), FS.readFile('/out/clip.mp4'))
})

describe('wivo, built', () => {
  it('checks', () => {
    const r = wivo('check')
    expect(r.stdout).toMatch(/Ready\.\n$/)
    expect(r.status).toBe(0)
  })

  it('optimizes an image', () => {
    const r = wivo('images', 'media/photo.jpg', '--out', 'public/images', '--role', 'card')
    expect(r.status, r.stderr).toBe(0)
    for (const f of ['photo-400w.avif', 'photo-400w.jpg', 'photo-800w.avif', 'photo-800w.jpg'])
      expect(existsSync(join(site, 'public', 'images', f)), f).toBe(true)
    expect(r.stdout).toContain(
      'srcset="/images/photo-400w.avif 400w, /images/photo-800w.avif 800w"',
    )
  })

  it('optimizes a video', () => {
    const r = wivo('videos', 'media/clip.mp4', '--out', 'public/videos', '--json')
    expect(r.status, r.stderr).toBe(0)
    const { results } = JSON.parse(r.stdout)
    expect(results[0]).toMatchObject({
      video: { width: 1280, height: 720, codec: 'avc1.64001f' },
      poster: { width: 1280, height: 720 },
    })
    expect(existsSync(join(site, 'public', 'videos', 'clip.mp4'))).toBe(true)
    expect(existsSync(join(site, 'public', 'videos', 'clip-poster.jpg'))).toBe(true)
  })

  it('prints no warnings', () => {
    expect(wivo('check').stderr).toBe('')
  })
})
