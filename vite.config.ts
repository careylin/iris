import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  // Served from https://careylin.github.io/Iris-color/, so emitted asset URLs
  // need the repo name prefixed. Must keep the repo's exact casing.
  base: '/Iris-color/',
  // GitHub Pages is set to deploy from main /docs, so the build output is
  // committed rather than published by a workflow.
  build: { outDir: 'docs' },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
})
