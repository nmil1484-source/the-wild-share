import './browser.js'
import './server.js'
import './preview.css'
import { createRoot } from 'react-dom/client'
import '../src/index.css'
import App from '../src/App.jsx'

createRoot(document.getElementById('root')).render(
  <>
    <aside id="preview-banner">
      <strong>Preview.</strong> Every listing and person is a sample, and nobody can pay. Look around and try things: you are signed in as Alex, who rents and lists gear.
      {' '}<button type="button" onClick={() => window.location.reload()}>Start over</button>
    </aside>
    <App />
  </>,
)
