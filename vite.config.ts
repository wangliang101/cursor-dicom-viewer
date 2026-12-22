import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { cornerstoneCompat } from './scripts/cornerstone-compat.mjs'
import manifest from './package.json' with { type: 'json' }

const compat = () => cornerstoneCompat(manifest.dependencies['@cornerstonejs/tools'])
export default defineConfig({
  base: './',
  plugins: [{ ...compat(), enforce: 'pre' }, react()],
  resolve: { alias: [{ find: /^events$/, replacement: 'events/events.js' }] },
  optimizeDeps: {
    rolldownOptions: { plugins: [compat()] },
    exclude: ['@cornerstonejs/dicom-image-loader'],
    include: [
      '@cornerstonejs/metadata',
      'dicom-parser',
      '@cornerstonejs/codec-libjpeg-turbo-8bit/decodewasmjs',
      '@cornerstonejs/codec-openjpeg/decodewasmjs',
      '@cornerstonejs/codec-charls/decodewasmjs',
      '@cornerstonejs/codec-libjxl/decodewasmjs',
      '@cornerstonejs/codec-openjph/wasmjs',
    ],
  },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2400 },
})
