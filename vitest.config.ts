import { defineConfig } from 'vitest/config'

// Engine tests run real encodes with the WebAssembly engines, which takes a while.
export default defineConfig({ test: { testTimeout: 180_000, hookTimeout: 60_000 } })
