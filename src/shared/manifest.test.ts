import { describe, expect, it } from 'vitest'
import { mergeManifest, type ManifestImage, type ManifestVideo } from './manifest.js'

const image = (name: string, bytes = 100): ManifestImage => ({
  name,
  role: 'content',
  mode: 'master',
  source: { file: `${name}.jpg`, width: 2000, height: 1000, bytes: 5000 },
  color: '#808080',
  outputs: [{ file: `${name}.jpg`, format: 'jpeg', width: 2000, height: 1000, bytes }],
})
const video: ManifestVideo = {
  name: 'reel',
  use: 'background',
  source: {
    file: 'reel.mov',
    width: 1920,
    height: 1080,
    duration: 4,
    fps: 59.94,
    bytes: 9,
    codec: 'hevc',
    hdr: null,
  },
  outputs: [
    {
      file: 'reel.mp4',
      codec: 'avc1.64001f',
      width: 1280,
      height: 720,
      fps: 29.97,
      duration: 4,
      audio: false,
      bytes: 5,
    },
  ],
  poster: { file: 'reel-poster.jpg', width: 1280, height: 720, bytes: 2 },
  html: '<video></video>',
}

describe('mergeManifest', () => {
  it('starts a manifest, sorted by name', () => {
    const text = mergeManifest(null, { images: [image('b'), image('a')] })!
    expect(JSON.parse(text)).toEqual({ generator: 'wivo', images: [image('a'), image('b')] })
  })

  it('replaces entries with the same name and keeps the rest, images and videos', () => {
    const first = mergeManifest(null, { images: [image('a'), image('b')] })
    const second = mergeManifest(first, { images: [image('b', 999)], videos: [video] })!
    expect(JSON.parse(second)).toEqual({
      generator: 'wivo',
      images: [image('a'), image('b', 999)],
      videos: [video],
    })
  })

  it('leaves alone a manifest.json wivo didn’t write', () => {
    expect(mergeManifest('{"name":"My App","icons":[]}', { videos: [video] })).toBeNull()
    expect(mergeManifest('not json', { videos: [video] })).toBeNull()
  })

  it('takes over the image optimizer’s manifest, moving its mode onto each image', () => {
    const { mode: _, ...old } = image('old')
    const existing = JSON.stringify({ generator: 'image-optimizer', mode: 'master', images: [old] })
    expect(JSON.parse(mergeManifest(existing, { images: [image('new')] })!).images).toEqual([
      image('new'),
      image('old'),
    ])
  })
})
