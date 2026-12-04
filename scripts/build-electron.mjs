import * as esbuild from 'esbuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const outDir = path.join(rootDir, 'dist-electron')

const sharedConfig = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  logLevel: 'info',
  external: ['electron', 'chokidar'],
}

export function getBuildConfigs() {
  return [
    {
      ...sharedConfig,
      entryPoints: [path.join(rootDir, 'electron', 'main', 'index.ts')],
      outfile: path.join(outDir, 'main.cjs'),
    },
    {
      ...sharedConfig,
      entryPoints: [path.join(rootDir, 'electron', 'preload', 'index.ts')],
      outfile: path.join(outDir, 'preload.cjs'),
    },
  ]
}

export async function buildElectron() {
  const configs = getBuildConfigs()
  await Promise.all(configs.map((config) => esbuild.build(config)))
}

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMainModule) {
  const isWatch = process.argv.includes('--watch')
  if (isWatch) {
    const contexts = await Promise.all(
      getBuildConfigs().map((config) => esbuild.context(config)),
    )
    await Promise.all(contexts.map((ctx) => ctx.watch()))
    console.log('[build-electron] Watching electron/main and electron/preload...')
  } else {
    await buildElectron()
  }
}
