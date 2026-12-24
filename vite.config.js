import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import watchman from './dev/watchman.js'

// GitHub Pages serves the site at https://<user>.github.io/<repo>/.
// In GitHub Actions, GITHUB_REPOSITORY is "<user>/<repo>"; locally it is unset.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1]
const base = repo && !repo.endsWith('.github.io') ? `/${repo}/` : '/'

export default defineConfig({
  plugins: [react(), watchman()],
  base,
  // three.js alone is about 1 MB, so the usual 500 kB warning would always fire.
  build: { chunkSizeWarningLimit: 1600 },
})
