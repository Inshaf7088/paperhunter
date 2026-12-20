import { useState } from 'react'
import {
  extractTopicsFromNotes,
  hasGeminiApiKey,
  isNoKeyError,
  NO_GEMINI_KEY_MESSAGE,
} from '../lib/gemini.js'
import { deleteNote, findNoteByName, saveNote } from '../lib/db.js'

function NotesTab({ subjectId, notes, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [keyMessage, setKeyMessage] = useState(null)

  async function handleFiles(event) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length === 0) return

    if (!hasGeminiApiKey()) {
      setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      return
    }
    setKeyMessage(null)

    setBusy(true)
    setError(null)
    setStatus(null)

    let saved = 0
    let skipped = 0

    try {
      for (const file of files) {
        const existing = await findNoteByName(subjectId, file.name)
        if (existing) {
          skipped += 1
          setStatus(`Skipped ${file.name} (already added).`)
          continue
        }

        setStatus(`Reading topics from ${file.name}...`)
        try {
          const topics = await extractTopicsFromNotes(file, (msg) => setNotice(msg))
          await saveNote(subjectId, file.name, topics)
          saved += 1
          setStatus(`Saved ${file.name}: ${topics.length} topic${topics.length === 1 ? '' : 's'}.`)
        } catch (err) {
          if (isNoKeyError(err)) {
            setKeyMessage(NO_GEMINI_KEY_MESSAGE)
          } else {
            setError(`${file.name}: ${err.message || 'Could not read topics from this PDF.'}`)
          }
        }
      }

      await onChanged()
      if (saved > 0 || skipped > 0) {
        setStatus(
          `Done. Added ${saved} note${saved === 1 ? '' : 's'}` +
            (skipped > 0 ? `, skipped ${skipped} already added file${skipped === 1 ? '' : 's'}.` : '.'),
        )
      }
    } catch (err) {
      setError(err.message || 'Could not save the notes.')
    } finally {
      setNotice(null)
      setBusy(false)
    }
  }

  async function handleDelete(noteId) {
    setError(null)
    try {
      await deleteNote(noteId)
      await onChanged()
    } catch (err) {
      setError(err.message || 'Could not delete this note.')
    }
  }

  return (
    <div className="stack">
      <div className="glass panel">
        <h2>Upload lecture notes</h2>
        <p className="muted">
          Add your lecture notes as PDF files. Gemini reads the topics so the AI can match
          them with past-paper questions.
        </p>

        <label className={`upload${busy ? ' upload-busy' : ''}`}>
          <input
            type="file"
            accept="application/pdf"
            multiple
            onChange={handleFiles}
            disabled={busy}
          />
          <span>{busy ? 'Working...' : 'Choose notes PDF files'}</span>
        </label>

        {status && <p className="status">{status}</p>}
        {notice && <p className="status">{notice}</p>}
        {error && <p className="error">{error}</p>}
        {keyMessage && <p className="key-message">{keyMessage}</p>}
      </div>

      <div className="glass panel">
        <h2>Uploaded notes</h2>
        {notes.length === 0 ? (
          <p className="muted">No notes yet. Upload a PDF to extract its topics.</p>
        ) : (
          <div className="stack">
            {notes.map((note) => (
              <article key={note.id} className="note-card">
                <div className="note-head">
                  <div>
                    <p className="list-title">{note.fileName}</p>
                    <p className="muted small">
                      {new Date(note.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    onClick={() => handleDelete(note.id)}
                    disabled={busy}
                  >
                    Delete
                  </button>
                </div>

                {note.topics.length === 0 ? (
                  <p className="muted small">No topics found in this note.</p>
                ) : (
                  <ul className="topic-list">
                    {note.topics.map((item) => (
                      <li key={item.topic} className="topic-item">
                        <span className="chip chip-topic">{item.topic}</span>
                        {item.subtopics.length > 0 && (
                          <span className="muted small">{item.subtopics.join(' &middot; ')}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default NotesTab
