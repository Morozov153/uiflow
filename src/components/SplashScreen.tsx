import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { SplashLogoIcon } from './Icons'

interface SplashScreenProps {
  ready: boolean
}

export function SplashScreen({ ready }: SplashScreenProps) {
  const { t } = useI18n()
  const [minElapsed, setMinElapsed] = useState(() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      return false
    }
  })
  const [leaving, setLeaving] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    if (minElapsed) return
    const timer = setTimeout(() => setMinElapsed(true), 1050)
    return () => clearTimeout(timer)
  }, [minElapsed])

  useEffect(() => {
    if (!ready || !minElapsed) return
    let reduced = false
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      reduced = false
    }
    if (reduced) {
      setHidden(true)
      return
    }
    setLeaving(true)
    const timer = setTimeout(() => setHidden(true), 320)
    return () => clearTimeout(timer)
  }, [ready, minElapsed])

  if (hidden) return null

  return (
    <div
      className={`uf-splash-overlay ${leaving ? 'is-leaving' : ''}`}
      role="status"
      aria-label={t('splash.loading')}
    >
      <div className="uf-splash-center">
        <div className="uf-app-squircle">
          <SplashLogoIcon size={56} strokeWidth={18} />
        </div>
        <h1 className="uf-splash-title">UIFlow</h1>
        <div className="uf-splash-progress" aria-hidden="true">
          <div className="uf-splash-progress-fill" />
        </div>
      </div>
    </div>
  )
}
