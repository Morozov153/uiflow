import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/app.css'
import './styles/studio.css'
import { App } from './App'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found')
}

// Prevent browser/pinch zoom outside the infinite canvas while letting canvas wheel handlers run first
window.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
    }
  },
  { passive: false },
)

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
