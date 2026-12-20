import { useEffect, useState } from 'react'
import { GEMINI_KEY_STORAGE, getGeminiApiKey } from '../lib/gemini.js'

function WelcomeModal({ onClose, onKeySaved }) {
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
    setMessage('Key saved. You can close this window and start using PaperHunter.')
    onKeySaved?.()
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to PaperHunter"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="glass modal welcome-modal">
        <div className="modal-head">
          <h2>Welcome to PaperHunter</h2>
          <button type="button" className="btn btn-small" onClick={onClose}>
            Close
          </button>
        </div>

        <p className="muted">Get set up in three steps.</p>

        <ol className="welcome-steps">
          <li>
            <p className="strong">1. Get a free Gemini API key</p>
            <a
              className="btn btn-small"
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Open aistudio.google.com/apikey
            </a>
          </li>
          <li>
            <p className="strong">2. Paste it in Settings (gear icon)</p>
            <p className="muted small">Or paste it below and save it now.</p>
          </li>
          <li>
            <p className="strong">
              3. Create a subject, upload your lecture notes and past papers, then
              search by typing what you studied
            </p>
          </li>
        </ol>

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
            />
          </label>
          <div className="row-actions">
            <button type="submit" className="btn btn-primary">
              Save
            </button>
          </div>
          {message && <p className="status">{message}</p>}
          {error && <p className="error">{error}</p>}
        </form>

        <p className="muted small">
          Your key and your papers stay in your own browser. Nothing is uploaded to any
          server except the PDFs sent to Google Gemini for reading.
        </p>

        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Get started
          </button>
        </div>
      </div>
    </div>
  )
}

export default WelcomeModal
