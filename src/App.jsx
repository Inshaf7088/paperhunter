import { useState } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Home from './pages/Home.jsx'
import Subject from './pages/Subject.jsx'
import SettingsModal from './components/SettingsModal.jsx'
import WelcomeModal from './components/WelcomeModal.jsx'
import { hasGeminiApiKey } from './lib/gemini.js'

const ONBOARDED_KEY = 'paperhunter_onboarded'

function isOnboarded() {
  try {
    return window.localStorage.getItem(ONBOARDED_KEY) === '1'
  } catch {
    return false
  }
}

function App() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(() => !isOnboarded())
  const [hasKey, setHasKey] = useState(hasGeminiApiKey)

  function closeWelcome() {
    try {
      window.localStorage.setItem(ONBOARDED_KEY, '1')
    } catch {
      // Ignore storage errors; the dialog still closes.
    }
    setWelcomeOpen(false)
  }

  return (
    <BrowserRouter>
      <div className="app">
        <header className="topbar">
          <Link to="/" className="brand">
            <span className="brand-mark">PH</span>
            <span>
              Paper<span className="brand-accent">Hunter</span>
            </span>
          </Link>
          <div className="topbar-right">
            <p className="topbar-note">Past papers, sorted by topic.</p>
            <button type="button" className="help-link" onClick={() => setWelcomeOpen(true)}>
              Help
            </button>
            <button
              type="button"
              className="btn btn-small icon-btn"
              onClick={() => setSettingsOpen(true)}
              aria-label="Settings"
              title="Settings"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </header>

        {!hasKey && (
          <div className="key-banner glass">
            <p>Add your free Gemini API key in Settings to use AI features</p>
            <button
              type="button"
              className="btn btn-small btn-primary"
              onClick={() => setSettingsOpen(true)}
            >
              Open Settings
            </button>
          </div>
        )}

        <main className="main">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/subject/:subjectId" element={<Subject />} />
          </Routes>
        </main>

        {settingsOpen && (
          <SettingsModal
            onClose={() => setSettingsOpen(false)}
            onSaved={() => setHasKey(hasGeminiApiKey())}
          />
        )}

        {welcomeOpen && (
          <WelcomeModal
            onClose={closeWelcome}
            onKeySaved={() => setHasKey(hasGeminiApiKey())}
          />
        )}
      </div>
    </BrowserRouter>
  )
}

export default App
