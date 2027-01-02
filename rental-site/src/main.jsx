import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Popups from './components/Popups'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <Popups />
  </StrictMode>,
)
