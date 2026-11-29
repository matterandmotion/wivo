#!/usr/bin/env node
// Checked before anything loads, so an old Node gets a plain message rather than an error.
const major = Number(process.versions.node.split('.')[0])
if (major < 22) {
  process.stderr.write(`wivo needs Node 22 or later; this is Node ${process.versions.node}.\n`)
  process.exit(2)
}

const { main } = await import('./main.js')

const write = (stream: NodeJS.WriteStream, text: string) =>
  new Promise<void>((done) => stream.write(text, () => done()))

// The engines' threads keep Node running, so exit once the output has been written.
const exit = async (code: number) => {
  await Promise.all([write(process.stdout, ''), write(process.stderr, '')])
  process.exit(code)
}

main(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  tty: !!process.stderr.isTTY,
}).then(exit, async (e: unknown) => {
  await write(process.stderr, `wivo: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`)
  await exit(1)
})
