import { useEffect, useState } from 'react'
import { GEMINI_KEY_STORAGE, getGeminiApiKey } from '../lib/gemini.js'

function SettingsModal({ onClose, onSaved }) {
  const [key, setKey] = useState(() => getGeminiApiKey())
  const [message, setMessage] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  function handleSave(event) {
    event.preventDefault()
    const clean = key.trim()
    if (!clean) {
      setError('Enter your Gemini API key.')
      setMessage(null)
      return
    }
    try {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, clean)
    } catch {
      setError('Could not save the key in this browser.')
      return
    }
    setKey(clean)
    setError(null)
    setMessage('Key saved. AI features are ready to use.')
    onSaved?.()
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="glass modal settings-modal">
        <div className="modal-head">
          <h2>Settings</h2>
          <button type="button" className="btn btn-small" onClick={onClose}>
            Close
          </button>
        </div>

        <form className="settings-form" onSubmit={handleSave}>
          <label className="field">
            <span>Your Gemini API key</span>
            <input
              className="input"
              type="text"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="Paste your API key here"
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </label>
          <p className="muted small">
            Your key stays in this browser only and is never uploaded to any server.
          </p>
          <p className="muted small">
            <a
              className="settings-link"
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Get a free key at aistudio.google.com/apikey
            </a>
          </p>

          <div className="row-actions">
            <button type="submit" className="btn btn-primary">
              Save
            </button>
          </div>

          {message && <p className="status">{message}</p>}
          {error && <p className="error">{error}</p>}
        </form>
      </div>
    </div>
  )
}

export default SettingsModal
