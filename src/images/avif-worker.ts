// One AVIF encoder (jSquash's single-threaded build) in a worker thread. Self-contained, with no
// relative imports, so the test runner can start it from the TypeScript source too.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parentPort } from 'node:worker_threads'
import encode, { init } from '@jsquash/avif/encode.js'

interface Job {
  id: number
  data: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
  quality: number
  speed: number
}

const require = createRequire(import.meta.url)
const ready = (async () => {
  const wasm = readFileSync(require.resolve('@jsquash/avif/codec/enc/avif_enc.wasm'))
  await init(await WebAssembly.compile(wasm))
})()

parentPort!.on('message', async ({ id, data, width, height, quality, speed }: Job) => {
  try {
    await ready
    const out = await encode({ data, width, height } as ImageData, { quality, speed })
    parentPort!.postMessage({ id, out }, [out])
  } catch (e) {
    parentPort!.postMessage({ id, error: e instanceof Error ? e.message : String(e) })
  }
})
