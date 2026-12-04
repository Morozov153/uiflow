import * as esbuild from 'esbuild'
import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { getBuildConfigs } from './build-electron.mjs'

const require = createRequire(import.meta.url)
const electronBinary = require('electron')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const devUrl = 'http://127.0.0.1:5173'

let viteProcess = null
let electronProcess = null
let isQuitting = false
let restartTimer = null

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (isQuitting) {
        reject(new Error('Dev server startup cancelled'))
        return
      }
      const req = http.get(url, (res) => {
        res.resume()
        resolve()
      })
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`))
        } else {
          setTimeout(attempt, 250)
        }
      })
      req.setTimeout(2000, () => {
        req.destroy()
      })
    }
    attempt()
  })
}

function startVite() {
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js')
  viteProcess = spawn(process.execPath, [viteBin], {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env },
  })
  viteProcess.on('exit', (code) => {
    if (!isQuitting) {
      console.error(`[dev] Vite exited unexpectedly with code ${code ?? 'null'}`)
      shutdown(code ?? 1)
    }
  })
}

function startElectron() {
  if (isQuitting) return
  const env = { ...process.env, UIFLOW_DEV_URL: devUrl }
  delete env.ELECTRON_RUN_AS_NODE

  const child = spawn(electronBinary, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    env,
  })
  electronProcess = child

  child.on('exit', (code) => {
    if (electronProcess === child) {
      electronProcess = null
      if (!isQuitting) {
        shutdown(code ?? 0)
      }
    }
  })
}

function restartElectron() {
  if (isQuitting) return
  if (restartTimer) clearTimeout(restartTimer)
  restartTimer = setTimeout(() => {
    restartTimer = null
    if (electronProcess) {
      const oldProcess = electronProcess
      electronProcess = null
      oldProcess.once('exit', () => {
        startElectron()
      })
      oldProcess.kill()
    } else {
      startElectron()
    }
  }, 150)
}

let esbuildContexts = []

async function shutdown(exitCode = 0) {
  if (isQuitting) return
  isQuitting = true
  if (restartTimer) clearTimeout(restartTimer)

  await Promise.allSettled(esbuildContexts.map((ctx) => ctx.dispose()))
  if (electronProcess) {
    electronProcess.kill()
    electronProcess = null
  }
  if (viteProcess) {
    viteProcess.kill()
    viteProcess = null
  }
  process.exit(exitCode)
}

process.on('SIGINT', () => void shutdown(0))
process.on('SIGTERM', () => void shutdown(0))

async function main() {
  startVite()

  let initialBuildCount = 0
  const configs = getBuildConfigs()
  const onRebuildPlugin = {
    name: 'uiflow-dev-restart',
    setup(build) {
      build.onEnd((result) => {
        if (result.errors.length > 0) return
        initialBuildCount += 1
        if (initialBuildCount > configs.length) {
          console.log('[dev] Electron bundle rebuilt, restarting Electron...')
          restartElectron()
        }
      })
    },
  }

  esbuildContexts = await Promise.all(
    configs.map((config) =>
      esbuild.context({
        ...config,
        plugins: [onRebuildPlugin],
      }),
    ),
  )

  await Promise.all(esbuildContexts.map((ctx) => ctx.watch()))
  await waitForServer(devUrl)
  startElectron()
}

main().catch((err) => {
  console.error('[dev] Failed to start:', err)
  void shutdown(1)
})
