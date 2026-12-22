import { useEffect, useState } from 'react'

export function RenameSubjectDialog({ subject, onSave, onClose, busy = false }) {
  const [name, setName] = useState(subject.name)
  const [error, setError] = useState(null)

  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  async function handleSubmit(event) {
    event.preventDefault()
    const clean = name.trim()
    if (!clean) {
      setError('Subject name cannot be empty.')
      return
    }
    setError(null)
    try {
      await onSave(clean)
    } catch (err) {
      setError(err?.message || 'Could not rename the subject.')
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Rename subject"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="glass confirm-modal" onSubmit={handleSubmit}>
        <div className="modal-head">
          <h2>Rename subject</h2>
        </div>
        <label className="field">
          <span>Subject name</span>
          <input
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="row-actions">
          <button type="button" className="btn btn-small" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}

export function DeleteSubjectDialog({
  subject,
  counts,
  onConfirm,
  onClose,
  busy = false,
}) {
  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  const papers = counts?.papers ?? 0
  const questions = counts?.questions ?? 0
  const notes = counts?.notes ?? 0

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Delete subject"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="glass confirm-modal">
        <div className="modal-head">
          <h2>Delete subject</h2>
        </div>
        <p>
          Delete subject &lsquo;{subject.name}&rsquo; with {papers} paper
          {papers === 1 ? '' : 's'}, {questions} question{questions === 1 ? '' : 's'}{' '}
          and {notes} note{notes === 1 ? '' : 's'}? This cannot be undone.
        </p>
        <p className="muted small">Tip: use Export first to keep a backup.</p>
        <div className="row-actions">
          <button type="button" className="btn btn-small" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={busy}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}
