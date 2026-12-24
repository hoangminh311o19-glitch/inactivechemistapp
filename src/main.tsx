import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './setup-assets' // phải import trước App (Excalidraw đọc đường dẫn font khi nạp)
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
