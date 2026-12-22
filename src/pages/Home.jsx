import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  addSubject,
  deleteSubject,
  exportData,
  importData,
  listSubjects,
  renameSubject,
  validateBackup,
} from '../lib/db.js'
import { DeleteSubjectDialog, RenameSubjectDialog } from '../components/SubjectDialogs.jsx'

const LAST_EXPORT_KEY = 'paperhunter:lastExport'
const BACKUP_REMINDER_MS = 7 * 24 * 60 * 60 * 1000

function needsBackupReminder() {
  try {
    const raw = window.localStorage.getItem(LAST_EXPORT_KEY)
    if (!raw) return true
    const time = Date.parse(raw)
    if (Number.isNaN(time)) return true
    return Date.now() - time > BACKUP_REMINDER_MS
  } catch {
    return false
  }
}

function Home() {
  const [subjects, setSubjects] = useState([])
  const [name, setName] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [message, setMessage] = useState(null)
  const [pendingImport, setPendingImport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [showBackupReminder, setShowBackupReminder] = useState(needsBackupReminder)
  const [menuOpenId, setMenuOpenId] = useState(null)
  const [renameTarget, setRenameTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const fileInputRef = useRef(null)

  async function load() {
    try {
      setSubjects(await listSubjects())
    } catch (err) {
      setError(err.message || 'Could not load subjects.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (!menuOpenId) return
    function closeMenu() {
      setMenuOpenId(null)
    }
    window.addEventListener('click', closeMenu)
    return () => window.removeEventListener('click', closeMenu)
  }, [menuOpenId])

  async function handleRename(newName) {
    if (!renameTarget) return
    setBusy(true)
    setError(null)
    try {
      await renameSubject(renameTarget.id, newName)
      setRenameTarget(null)
      await load()
    } catch (err) {
      setError(err.message || 'Could not rename the subject.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setBusy(true)
    setError(null)
    try {
      await deleteSubject(deleteTarget.id)
      setDeleteTarget(null)
      setMessage(`Deleted subject '${deleteTarget.name}'.`)
      await load()
    } catch (err) {
      setError(err.message || 'Could not delete the subject.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const clean = name.trim()
    if (!clean) return

    try {
      await addSubject(clean)
      setName('')
      setShowForm(false)
      await load()
    } catch (err) {
      setError(err.message || 'Could not add the subject.')
    }
  }

  async function handleExport() {
    setError(null)
    setMessage(null)
    try {
      const data = await exportData()
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const date = new Date().toISOString().slice(0, 10)
      link.href = url
      link.download = `paperhunter-backup-${date}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      try {
        window.localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString())
      } catch {
        // Storage may be unavailable; the export itself still worked.
      }
      setShowBackupReminder(false)
      setMessage(
        `Exported ${data.subjects.length} subjects, ${data.papers.length} papers, ` +
          `${data.questions.length} questions and ${data.notes.length} notes.`,
      )
    } catch (err) {
      setError(err.message || 'Could not export the data.')
    }
  }

  function handleImportFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setError(null)
    setMessage(null)
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const data = validateBackup(JSON.parse(reader.result))
        const counts = {
          subjects: data.subjects.length,
          papers: data.papers.length,
          questions: data.questions.length,
          notes: data.notes.length,
        }
        setPendingImport({ data, fileName: file.name, counts })
      } catch (err) {
        setError(
          err?.message === 'The file is not valid PaperHunter data.'
            ? err.message
            : 'The file is not valid JSON.',
        )
      }
    }
    reader.onerror = () => setError('Could not read the file.')
    reader.readAsText(file)
  }

  async function handleImport(mode) {
    if (!pendingImport) return
    setBusy(true)
    setError(null)
    try {
      const result = await importData(pendingImport.data, mode)
      const skipped = {
        questions: pendingImport.counts.questions - result.questions,
      }
      setPendingImport(null)
      setMessage(
        `Imported ${result.subjects} subjects, ${result.papers} papers, ` +
          `${result.questions} questions and ${result.notes} notes.` +
          (mode === 'merge' && skipped.questions > 0
            ? ` Skipped ${skipped.questions} duplicate questions.`
            : ''),
      )
      await load()
    } catch (err) {
      setError(err.message || 'Could not import the data.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <h1>Subjects</h1>
          <p className="muted">Pick a subject to add papers and study questions.</p>
        </div>
        <div className="row-actions">
          <button className="btn btn-small" onClick={handleExport}>
            Export
          </button>
          <button
            className="btn btn-small"
            onClick={() => fileInputRef.current?.click()}
          >
            Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            style={{ display: 'none' }}
          />
          <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Cancel' : 'Add Subject'}
          </button>
        </div>
      </div>

      {showBackupReminder && (
        <p className="backup-reminder">
          Backup your data. Use Export to save a copy of your subjects, papers,
          questions and note topics.
        </p>
      )}

      {showForm && (
        <form className="glass add-form" onSubmit={handleSubmit}>
          <input
            className="input"
            placeholder="Subject name, e.g. Data Structures"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
          <button className="btn btn-primary" type="submit">
            Create
          </button>
        </form>
      )}

      {pendingImport && (
        <div className="glass add-form import-panel">
          <p>
            <strong>{pendingImport.fileName}</strong> has{' '}
            {pendingImport.counts.subjects} subjects, {pendingImport.counts.papers}{' '}
            papers, {pendingImport.counts.questions} questions and{' '}
            {pendingImport.counts.notes} notes.
          </p>
          <p>
            <strong>Merge with existing data or Replace everything?</strong>
          </p>
          <p className="muted">
            Merge keeps your current data and skips duplicate questions. Replace
            deletes all current data first (saved PDFs are removed too).
          </p>
          <div className="row-actions">
            <button
              className="btn btn-primary"
              onClick={() => handleImport('merge')}
              disabled={busy}
            >
              Merge with existing data
            </button>
            <button
              className="btn btn-danger"
              onClick={() => handleImport('replace')}
              disabled={busy}
            >
              Replace everything
            </button>
            <button
              className="btn btn-small"
              onClick={() => setPendingImport(null)}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {message && <p className="muted">{message}</p>}
      {loading && <p className="muted">Loading...</p>}

      {!loading && subjects.length === 0 && (
        <div className="glass empty">
          <h2>No subjects yet</h2>
          <p className="muted">Add your first subject to start hunting papers.</p>
        </div>
      )}

      <div className="subject-grid">
        {subjects.map((subject) => (
          <div key={subject.id} className="glass subject-card">
            <Link to={`/subject/${subject.id}`} className="subject-card-link">
              <h2>{subject.name}</h2>
              <p className="count">
                {subject.questionCount} question{subject.questionCount === 1 ? '' : 's'}
              </p>
              <span className="card-arrow">Open</span>
            </Link>
            <div
              className="card-menu"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="card-menu-btn"
                aria-label={`Actions for ${subject.name}`}
                aria-haspopup="menu"
                aria-expanded={menuOpenId === subject.id}
                onClick={() =>
                  setMenuOpenId((current) => (current === subject.id ? null : subject.id))
                }
              >
                &hellip;
              </button>
              {menuOpenId === subject.id && (
                <div className="card-menu-list" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpenId(null)
                      setRenameTarget(subject)
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="danger-item"
                    onClick={() => {
                      setMenuOpenId(null)
                      setDeleteTarget(subject)
                    }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {renameTarget && (
        <RenameSubjectDialog
          subject={renameTarget}
          onSave={handleRename}
          onClose={() => setRenameTarget(null)}
          busy={busy}
        />
      )}

      {deleteTarget && (
        <DeleteSubjectDialog
          subject={deleteTarget}
          counts={{
            papers: deleteTarget.paperCount,
            questions: deleteTarget.questionCount,
            notes: deleteTarget.noteCount,
          }}
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
          busy={busy}
        />
      )}
    </section>
  )
}

export default Home
