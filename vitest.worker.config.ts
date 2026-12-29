import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [cloudflareTest({
    wrangler: { configPath: './wrangler.jsonc' },
    remoteBindings: false,
    miniflare: {
      bindings: { CHAT_SHARED_SECRET: 'ultimate-xo-test-secret-at-least-32-characters' },
      serviceBindings: { CHAT: async () => new Response(null, { status: 202 }) },
    },
  })],
  test: { include: ['workers/**/*.test.ts'] },
})
