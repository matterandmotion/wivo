import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Runner, type FFmpegCore } from './ffmpeg.js'

const require = createRequire(import.meta.url)

/** ffmpeg-lite's version, from its package. */
export const CORE_VERSION: string = require('@matterandmotion/ffmpeg-lite/package.json').version

let loading: Promise<Runner> | undefined

/**
 * Loads ffmpeg-lite's multi-threaded build, the one browsers use when cross-origin isolated,
 * so outputs are byte-identical to the video optimizer's. In Node its thread pool grows as
 * needed. Loaded once per process.
 */
export function loadVideoEngine(): Promise<Runner> {
  loading ??= (async () => {
    quietTypelessWarning()
    const url = pathToFileURL(require.resolve('@matterandmotion/ffmpeg-lite/mt/ffmpeg-core.js'))
    const { default: create } = await import(url.href)
    const core: FFmpegCore = await create()
    return new Runner(core)
  })()
  return loading
}

/**
 * ffmpeg-lite's package doesn't say its JavaScript is an ES module (saying so breaks its
 * threads in Node), so Node warns that it reparsed it. The warning means nothing to a user.
 */
function quietTypelessWarning() {
  const emit = process.emitWarning
  process.emitWarning = function (warning: string | Error, ...rest: unknown[]) {
    const options = rest[0] as { code?: string } | string | undefined
    const code = typeof options === 'object' ? options?.code : rest[1]
    if (code === 'MODULE_TYPELESS_PACKAGE_JSON') return
    return (emit as (...args: unknown[]) => void).call(process, warning, ...rest)
  } as typeof process.emitWarning
}

/** Emscripten's WORKERFS, which reads files in slices through a `reader`. */
interface Workerfs {
  reader: { readAsArrayBuffer(chunk: DiskSlice): ArrayBuffer } | null
  DIR_MODE: number
  FILE_MODE: number
  createNode(
    parent: unknown,
    name: string,
    mode: number,
    dev: number,
    contents?: unknown,
    mtime?: Date,
  ): unknown
}

interface DiskSlice {
  size: number
  read(): ArrayBuffer
}

/**
 * Mounts a file from disk read-only at /in, under a safe name keeping its extension, and runs
 * `run` with its path. FFmpeg reads it in slices as it goes, so a video of several gigabytes is
 * never copied into memory.
 *
 * This is the browser's WORKERFS, fed from the disk: its mount insists on running in a web
 * worker, so a mount of our own creates the same nodes, and its reader reads with `readSync`.
 */
export function withDiskFile<T>(runner: Runner, path: string, run: (input: string) => T): T {
  const { FS } = runner.core
  const workerfs = FS.filesystems.WORKERFS as Workerfs
  workerfs.reader = { readAsArrayBuffer: (chunk) => chunk.read() }
  const ext = /^\.([a-z0-9]{1,5})$/i.exec(extname(path))?.[1].toLowerCase() ?? 'bin'
  const name = `input.${ext}`
  const fd = openSync(path, 'r')
  try {
    const size = fstatSync(fd).size
    const file = {
      name,
      size,
      slice(start: number, end: number): DiskSlice {
        const length = Math.max(0, Math.min(end, size) - start)
        return {
          size: length,
          read() {
            const buf = new Uint8Array(length)
            for (let got = 0; got < length;) {
              const n = readSync(fd, buf, got, length - got, start + got)
              if (n === 0) break
              got += n
            }
            return buf.buffer
          },
        }
      },
    }
    const diskfs = {
      ...workerfs,
      mount: () => {
        const root = workerfs.createNode(null, '/', workerfs.DIR_MODE, 0)
        workerfs.createNode(root, name, workerfs.FILE_MODE, 0, file, new Date(0))
        return root
      },
    }
    FS.mount(diskfs, {}, '/in')
    try {
      return run(`/in/${name}`)
    } finally {
      FS.unmount('/in')
    }
  } finally {
    closeSync(fd)
  }
}
