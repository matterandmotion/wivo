import { basename } from 'node:path'
import type { ImageEngine } from '../images/engine.js'
import type { Markup } from '../images/snippet.js'
import { writeOutputs } from '../shared/files.js'
import { formatDuration } from '../shared/format.js'
import type { ManifestVideo } from '../shared/manifest.js'
import { ENCODE_THREADS, READER_THREADS } from './args.js'
import { withDiskFile } from './engine.js'
import { EngineError } from './errors.js'
import type { Progress, Runner } from './ffmpeg.js'
import { codecName, failureMessage } from './messages.js'
import { readMp4 } from './mp4.js'
import {
  AUDIO_CODECS,
  checkSource,
  planEncode,
  type Quality,
  type Sound,
  type Use,
} from './plan.js'
import { posterJpeg } from './poster.js'
import { videoMarkup, type VideoSnippet } from './snippet.js'
import type { SourceInfo } from './types.js'

export interface VideoSettings {
  use: Use
  quality: Quality
  /** Only Hero and Content have a choice; unset means the use's default. */
  sound?: Sound
  /** URL path of the output folder, for the markup. */
  path: string
  markup: Markup
}

export interface VideoResult {
  source: string
  /** Base name of the outputs, e.g. `hero-reel`. */
  name: string
  use: Use
  /** What the source is. */
  info: {
    width: number
    height: number
    duration: number
    fps: number
    codec: string
    hdr: 'hlg' | 'pq' | null
    audio: boolean
    bytes: number
  } | null
  /** What will be made. */
  plan: {
    width: number
    height: number
    fps: number
    crf: number
    preset: string
    level: string
    /** e.g. `AAC 128 kbit/s stereo`, or null for no sound. */
    audio: string | null
  } | null
  video: {
    file: string
    codec: string
    width: number
    height: number
    fps: number
    duration: number
    audio: boolean
    bytes: number
  } | null
  poster: { file: string; width: number; height: number; bytes: number } | null
  markup: VideoSnippet | null
  /** How long the encode took. */
  seconds: number | null
  warnings: string[]
  error: string | null
  /** FFmpeg's last log lines, when it failed. */
  details: string | null
}

/** Loops should be short: they load faster, and long ones are easy to notice repeating. */
const LONG_LOOP = 60

/** Optimizes one video into `out`, or only plans it when `dryRun` is set. */
export function optimizeVideo(
  runner: Runner,
  images: ImageEngine,
  source: string,
  name: string,
  settings: VideoSettings,
  out: string,
  dryRun: boolean,
  onProgress?: (progress: Progress) => void,
): { result: VideoResult; manifest: ManifestVideo | null } {
  const result: VideoResult = {
    source,
    name,
    use: settings.use,
    info: null,
    plan: null,
    video: null,
    poster: null,
    markup: null,
    seconds: null,
    warnings: [],
    error: null,
    details: null,
  }
  const fail = (e: unknown, info?: SourceInfo) => {
    if (e instanceof EngineError) {
      result.error = failureMessage(e.kind, info?.video.codec)
      result.details = e.details || null
    } else
      result.error = `${failureMessage('failed')} ${e instanceof Error ? e.message : String(e)}`
    return { result, manifest: null }
  }

  let info: SourceInfo
  try {
    info = withDiskFile(runner, source, (input) => runner.probe(input))
  } catch (e) {
    return fail(e)
  }
  const fps = (r: [number, number]) => Math.round((r[0] / r[1]) * 1000) / 1000
  result.info = {
    width: info.video.width,
    height: info.video.height,
    duration: info.duration,
    fps: fps(info.video.fps),
    codec: info.video.codec,
    hdr: info.video.colour.hdr,
    audio: !!info.audio,
    bytes: info.bytes,
  }
  const problem = checkSource(info)
  if (problem) {
    result.error = failureMessage(problem, info.video.codec)
    return { result, manifest: null }
  }

  const plan = planEncode(info, {
    use: settings.use,
    quality: settings.quality,
    sound: settings.sound,
  })
  result.plan = {
    width: plan.width,
    height: plan.height,
    fps: fps(plan.fps),
    crf: plan.crf,
    preset: plan.preset,
    level: plan.level,
    audio: plan.audio
      ? `AAC ${plan.audio.bitrate} kbit/s ${plan.audio.channels === 1 ? 'mono' : 'stereo'}`
      : null,
  }
  if (info.video.colour.hdr) result.warnings.push('HDR: converted to standard range.')
  if (settings.use !== 'content' && info.duration > LONG_LOOP)
    result.warnings.push(
      `Long for a loop (${formatDuration(info.duration)}). Shorter loops load faster.`,
    )
  if (info.audio && !AUDIO_CODECS.includes(info.audio.codec) && settings.sound !== 'remove')
    result.warnings.push(
      `The sound is ${codecName(info.audio.codec)}, which can’t be read here, so it’s left out.`,
    )

  const files = { video: `${name}.mp4`, poster: `${name}-poster.jpg` }
  const snippet = (width: number, height: number) =>
    videoMarkup(
      settings.use,
      { ...files, width, height },
      {
        path: settings.path,
        markup: settings.markup,
        duration: info.duration,
      },
    )
  if (dryRun) {
    result.markup = snippet(plan.width, plan.height)
    return { result, manifest: null }
  }

  let mp4: Uint8Array
  let poster: Uint8Array
  const started = performance.now()
  try {
    mp4 = withDiskFile(runner, source, (input) =>
      runner.encode(input, plan, ENCODE_THREADS, onProgress),
    )
    // Self-check: the index first, no location left, no rotation to apply.
    const check = readMp4(mp4)
    const track = check.tracks.find((t) => t.handler === 'vide')
    if (!check.faststart || check.hasLocation || !track || track.transformed)
      throw new Error('the output failed its self-check')

    // The poster comes from the output, so it matches what plays.
    const { FS } = runner.core
    if (!FS.analyzePath('/work').exists) FS.mkdir('/work')
    FS.writeFile('/work/output.mp4', mp4)
    try {
      const frame = runner.frame(
        '/work/output.mp4',
        {
          stream: 0,
          time: Math.min(plan.posterTime, Math.max(0, track.duration - 0.1)),
          width: plan.width,
          height: plan.height,
          colour: { kind: 'sdr', matrix: 'bt709', range: 'tv' },
        },
        READER_THREADS,
      )
      poster = posterJpeg(images.vips, frame)
    } finally {
      FS.unlink('/work/output.mp4')
    }

    const tracks = check.tracks
    const video = tracks.find((t) => t.handler === 'vide')!
    const [written, posterPath] = writeOutputs(
      out,
      [
        { name: files.video, bytes: mp4 },
        { name: files.poster, bytes: poster },
      ],
      [source],
    )
    result.seconds = Math.round((performance.now() - started) / 100) / 10
    const audio = tracks.some((t) => t.handler === 'soun')
    result.video = {
      file: written,
      codec: video.codec ?? 'avc1',
      width: plan.width,
      height: plan.height,
      fps: video.fps ? fps(video.fps) : fps(plan.fps),
      duration: Math.round(video.duration * 1000) / 1000,
      audio,
      bytes: mp4.length,
    }
    result.poster = {
      file: posterPath,
      width: plan.width,
      height: plan.height,
      bytes: poster.length,
    }
    if (mp4.length > info.bytes) result.warnings.push('Larger than the original.')
  } catch (e) {
    return fail(e, info)
  }

  result.markup = snippet(plan.width, plan.height)
  const v = result.video!
  return {
    result,
    manifest: {
      name,
      use: settings.use,
      source: {
        file: basename(source),
        width: info.video.width,
        height: info.video.height,
        duration: Math.round(info.duration * 1000) / 1000,
        fps: result.info.fps,
        bytes: info.bytes,
        codec: info.video.codec,
        hdr: info.video.colour.hdr,
      },
      outputs: [
        {
          file: files.video,
          codec: v.codec,
          width: v.width,
          height: v.height,
          fps: v.fps,
          duration: v.duration,
          audio: v.audio,
          bytes: v.bytes,
        },
      ],
      poster: { file: files.poster, width: v.width, height: v.height, bytes: poster.length },
      html: videoMarkup(
        settings.use,
        { ...files, width: v.width, height: v.height },
        {
          path: settings.path,
          duration: info.duration,
        },
      ).body,
    },
  }
}
