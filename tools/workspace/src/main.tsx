import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import WorkspaceTheme from './components/WorkspaceTheme'
import './styles/tokens.css'
import './styles/global.css'
import './styles/workspace-theme.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WorkspaceTheme />
    <App />
  </StrictMode>,
)
