const path = require('node:path')
const fs = require('node:fs')

/**
 * electron-builder afterPack hook:
 * Embeds build/icon.ico and Windows PE version metadata (ProductName, FileDescription,
 * OriginalFilename, etc.) into UIFlow.exe via rcedit without triggering winCodeSign
 * macOS symlink extraction errors on Windows.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const productFilename = context.packager.appInfo.productFilename
  const version = context.packager.appInfo.version || '1.0.0'
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`)
  const iconPath = path.resolve(context.packager.projectDir, 'build', 'icon.ico')

  if (!fs.existsSync(exePath)) {
    console.warn(`[afterPack] Executable not found at ${exePath}, skipping rcedit`)
    return
  }

  const { rcedit } = await import('rcedit')
  const options = {
    icon: iconPath,
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: 'UIFlow',
      FileDescription: 'UIFlow',
      CompanyName: 'UIFlow',
      OriginalFilename: `${productFilename}.exe`,
      LegalCopyright: 'Copyright © UIFlow',
    },
  }

  let lastError
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      if (attempt > 1) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 600))
      }
      await rcedit(exePath, options)
      lastError = null
      break
    } catch (err) {
      lastError = err
    }
  }
  if (lastError) {
    throw lastError
  }

  console.log(`[afterPack] Patched ${exePath} with UIFlow icon and Windows metadata`)
}
