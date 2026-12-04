import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import { WinCloseIcon, WinMaximizeIcon, WinMinimizeIcon, WinRestoreIcon } from '../Icons'

export function WindowControls() {
  const { t } = useI18n()
  const [isMaximized, setIsMaximized] = useState(false)

  useEffect(() => {
    if (!window.uiflow) return
    let active = true
    void window.uiflow
      .windowGetMaximized()
      .then((val) => {
        if (active) setIsMaximized(val)
      })
      .catch(() => {})
    const unsubscribe = window.uiflow.onWindowMaximizedChange((val) => {
      if (active) setIsMaximized(val)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const handleToggleMaximize = () => {
    void window.uiflow
      ?.windowToggleMaximize()
      .then((val) => {
        if (typeof val === 'boolean') setIsMaximized(val)
      })
      .catch(() => {})
  }

  return (
    <div
      className="uf-win-controls uf-no-drag"
      role="group"
      aria-label={t('window.controls')}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="uf-win-btn"
        title={t('window.minimize')}
        aria-label={t('window.minimize')}
        onClick={(event) => {
          event.stopPropagation()
          void window.uiflow?.windowMinimize()
        }}
      >
        <WinMinimizeIcon size={12} />
      </button>
      <button
        type="button"
        className="uf-win-btn"
        title={isMaximized ? t('window.restore') : t('window.maximize')}
        aria-label={isMaximized ? t('window.restore') : t('window.maximize')}
        onClick={(event) => {
          event.stopPropagation()
          handleToggleMaximize()
        }}
      >
        {isMaximized ? <WinRestoreIcon size={12} /> : <WinMaximizeIcon size={12} />}
      </button>
      <button
        type="button"
        className="uf-win-btn is-close"
        title={t('window.close')}
        aria-label={t('window.close')}
        onClick={(event) => {
          event.stopPropagation()
          void window.uiflow?.windowClose()
        }}
      >
        <WinCloseIcon size={12} />
      </button>
    </div>
  )
}
