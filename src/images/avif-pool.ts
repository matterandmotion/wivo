import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import type { AvifEncoder, RgbaImage } from './types.js'

/** speed 5 matches libvips' default AVIF effort, as in the image optimizer. */
const SPEED = 5

type Pending = { resolve: (out: ArrayBuffer) => void; reject: (e: Error) => void }

/**
 * AVIF encoders in worker threads. Node only has jSquash's single-threaded build, and an AVIF is
 * by far the slowest part of an image (seconds, against milliseconds for the rest), so several
 * encode at once: every width of an image, and several images.
 */
export class AvifPool {
  private workers: Worker[] = []
  private idle: Worker[] = []
  private queue: { job: object; transfer: ArrayBuffer[]; pending: Pending }[] = []
  private pending = new Map<number, Pending>()
  private busy = new Map<Worker, number>()
  private seq = 0

  constructor(readonly size = Math.max(1, Math.min(availableParallelism(), 8))) {}

  readonly encode: AvifEncoder = (image: RgbaImage, quality: number) =>
    new Promise<ArrayBuffer>((resolve, reject) => {
      const job = {
        data: image.data,
        width: image.width,
        height: image.height,
        quality,
        speed: SPEED,
      }
      this.queue.push({ job, transfer: [image.data.buffer], pending: { resolve, reject } })
      this.next()
    })

  private next() {
    while (this.queue.length) {
      const worker = this.idle.pop() ?? (this.workers.length < this.size ? this.start() : null)
      if (!worker) return
      const { job, transfer, pending } = this.queue.shift()!
      const id = ++this.seq
      this.pending.set(id, pending)
      this.busy.set(worker, id)
      worker.postMessage({ id, ...job }, transfer)
    }
  }

  private start(): Worker {
    const js = new URL('./avif-worker.js', import.meta.url)
    // Tests run the TypeScript source, where only avif-worker.ts exists.
    const url = existsSync(fileURLToPath(js)) ? js : new URL('./avif-worker.ts', import.meta.url)
    const worker = new Worker(url)
    // Idle encoders don't keep the process running.
    worker.unref()
    worker.on(
      'message',
      ({ id, out, error }: { id: number; out?: ArrayBuffer; error?: string }) => {
        const p = this.pending.get(id)
        this.pending.delete(id)
        this.busy.delete(worker)
        this.idle.push(worker)
        if (error || !out) p?.reject(new Error(error ?? 'AVIF encoder returned nothing'))
        else p?.resolve(out)
        this.next()
      },
    )
    worker.on('error', (e) => {
      const id = this.busy.get(worker)
      if (id !== undefined) this.pending.get(id)?.reject(e)
      this.workers = this.workers.filter((w) => w !== worker)
      this.idle = this.idle.filter((w) => w !== worker)
      this.busy.delete(worker)
      this.next()
    })
    this.workers.push(worker)
    return worker
  }

  /** Ends every encoder. */
  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()))
    this.workers = []
    this.idle = []
  }
}
