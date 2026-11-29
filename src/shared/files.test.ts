import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  clashes,
  collectInputs,
  servedPath,
  updateManifest,
  UsageError,
  writeOutputs,
} from './files.js'

const temp = () => mkdtempSync(join(tmpdir(), 'wivo-'))

describe('servedPath', () => {
  it('works out the URL path from public/ or static/', () => {
    expect(servedPath('site/public/images')).toBe('/images/')
    expect(servedPath('site/public/media/team photos')).toBe('/media/team%20photos/')
    expect(servedPath('app/static')).toBe('/')
    expect(servedPath('src/assets/images')).toBeNull()
  })
})

describe('collectInputs', () => {
  it('finds files by extension in folders, in name order, skipping the output folder', () => {
    const dir = temp()
    mkdirSync(join(dir, 'out'))
    mkdirSync(join(dir, 'sub'))
    for (const f of ['b.JPG', 'a.png', 'notes.txt', '.hidden.jpg', 'sub/c.webp', 'out/a-400w.jpg'])
      writeFileSync(join(dir, f), '')
    expect(collectInputs([dir], ['jpg', 'png', 'webp'], join(dir, 'out'))).toEqual(
      ['a.png', 'b.JPG', 'sub/c.webp'].map((f) => join(dir, f)),
    )
  })

  it('takes files as given, and says when one is missing', () => {
    const dir = temp()
    writeFileSync(join(dir, 'clip.xyz'), '')
    expect(collectInputs([join(dir, 'clip.xyz')], ['mp4'])).toEqual([join(dir, 'clip.xyz')])
    expect(() => collectInputs([join(dir, 'nope.jpg')], ['jpg'])).toThrow(UsageError)
  })
})

describe('writeOutputs', () => {
  it('writes files and replaces ones with the same name', () => {
    const out = join(temp(), 'public', 'images')
    writeOutputs(out, [{ name: 'a.jpg', bytes: new Uint8Array([1]) }], [])
    writeOutputs(out, [{ name: 'a.jpg', bytes: new Uint8Array([2]) }], [])
    expect([...readFileSync(join(out, 'a.jpg'))]).toEqual([2])
  })

  it('refuses to replace an original', () => {
    const dir = temp()
    writeFileSync(join(dir, 'hero.jpg'), 'original')
    expect(() =>
      writeOutputs(
        dir,
        [{ name: 'hero.jpg', bytes: new Uint8Array([1]) }],
        [join(dir, 'hero.jpg')],
      ),
    ).toThrow(/would replace the original/)
    expect(readFileSync(join(dir, 'hero.jpg'), 'utf8')).toBe('original')
  })
})

describe('updateManifest', () => {
  it('leaves a web app manifest alone', () => {
    const dir = temp()
    writeFileSync(join(dir, 'manifest.json'), '{"name":"App"}')
    expect(updateManifest(dir, { images: [] })).toBe(false)
    expect(readFileSync(join(dir, 'manifest.json'), 'utf8')).toBe('{"name":"App"}')
  })
})

describe('clashes', () => {
  it('finds originals in the output folder that an output would replace', () => {
    const out = join('site', 'public', 'images')
    const inside = (f: string) => join(out, f)
    expect(
      clashes(
        [inside('team.jpg'), inside('logo.png'), join('media', 'team.jpg')],
        out,
        'images',
        true,
      ),
    ).toEqual([inside('team.jpg'), inside('logo.png')])
    // A responsive set only writes names with widths.
    expect(clashes([inside('team.jpg'), inside('team-800w.jpg')], out, 'images')).toEqual([
      inside('team-800w.jpg'),
    ])
    expect(clashes([inside('reel.mp4'), inside('reel.mov')], out, 'videos')).toEqual([
      inside('reel.mp4'),
    ])
    expect(clashes([inside('Team Photo.JPG')], out, 'images', true)).toEqual([])
  })
})
