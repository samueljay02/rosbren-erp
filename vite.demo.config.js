// ONE self-contained HTML with the database built in (PGlite) — no Supabase needed: npm run build:demo
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile({ useRecommendedBuildConfig: false })],
  define: { 'import.meta.env.VITE_LOCAL_MODE': JSON.stringify('true') },
  build: {
    outDir: 'dist-demo',
    // Postgres engine files are embedded compressed by scripts/finish-demo.mjs instead
    assetsInlineLimit: (file) => !/(pglite\.(wasm|data)|initdb\.wasm)$/.test(file),
    cssCodeSplit: false,
    chunkSizeWarningLimit: 20000,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
