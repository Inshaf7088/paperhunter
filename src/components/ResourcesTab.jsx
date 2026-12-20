import { useState } from 'react'
import {
  extractQuestions,
  hasGeminiApiKey,
  isNoKeyError,
  NO_GEMINI_KEY_MESSAGE,
} from '../lib/gemini.js'
import { deletePaper, getPaperFile, savePaper, savePaperFile } from '../lib/db.js'

function ResourcesTab({ subjectId, papers, noteTopics = [], onSaved }) {
  const [topicList, setTopicList] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [warning, setWarning] = useState(null)
  const [keyMessage, setKeyMessage] = useState(null)

  function getAllowedTopics() {
    const manualTopics = topicList
      .split(',')
      .map((topic) => topic.trim())
      .filter(Boolean)
    return [...new Set([...noteTopics, ...manualTopics])]
  }

  async function handleFiles(event) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length === 0) return

    if (!hasGeminiApiKey()) {
      setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      return
    }
    setKeyMessage(null)

    const allowedTopics = getAllowedTopics()

    setBusy(true)
    setError(null)
    setWarning(null)
    setNotice(null)

    try {
      for (const file of files) {
        const paperName = file.name.replace(/\.pdf$/i, '')
        setStatus(`Extracting ${file.name}...`)
        const { questions: extracted, warning: missingWarning } = await extractQuestions(
          file,
          paperName,
          allowedTopics,
          setNotice,
        )
        setNotice('Saving...')
        await savePaper(subjectId, paperName, extracted, { file })
        if (missingWarning) {
          setWarning(
            `Saved ${extracted.length} questions. Some questions may be missing (network error). Click Re-extract to try again.`,
          )
        }
        setStatus(`Saved ${paperName}: ${extracted.length} questions.`)
      }
      await onSaved()
    } catch (err) {
      if (isNoKeyError(err)) setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      else setError(err.message || 'Extraction failed. Check your API key and the PDF.')
    } finally {
      setNotice(null)
      setBusy(false)
    }
  }

  async function handleDelete(paper) {
    const count = paper.questionCount ?? 0
    const ok = window.confirm(
      `Delete this paper and its ${count} question${count === 1 ? '' : 's'}?`,
    )
    if (!ok) return

    setBusy(true)
    setError(null)
    setStatus(`Deleting ${paper.name}...`)

    try {
      await deletePaper(subjectId, paper)
      await onSaved()
      setStatus(`Deleted ${paper.name}.`)
    } catch (err) {
      setError(err.message || 'Could not delete this paper.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAttachPdf(paper, event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      setError('Please choose a PDF file.')
      return
    }

    setBusy(true)
    setError(null)
    setStatus(`Attaching PDF to ${paper.name}...`)

    try {
      await savePaperFile(paper.id, subjectId, file.name, file)
      await onSaved()
      setStatus(`Attached PDF to ${paper.name}. Page view is now available.`)
    } catch (err) {
      setError(err.message || 'Could not attach the PDF.')
    } finally {
      setBusy(false)
    }
  }

  async function handleReextract(paper) {
    const ok = window.confirm(
      `Re-extract "${paper.name}"? Old questions will be replaced.`,
    )
    if (!ok) return

    if (!hasGeminiApiKey()) {
      setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      return
    }
    setKeyMessage(null)

    setBusy(true)
    setError(null)
    setWarning(null)
    setStatus(`Loading ${paper.name}...`)

    try {
      const blob = await getPaperFile(paper.id)
      if (!blob) {
        setError('The PDF file is not stored. Upload the paper again.')
        return
      }

      const allowedTopics = getAllowedTopics()
      setStatus(`Re-extracting ${paper.name}...`)
      const { questions: extracted, warning: missingWarning } = await extractQuestions(
        blob,
        paper.name,
        allowedTopics,
        setNotice,
      )

      setNotice('Saving...')
      await deletePaper(subjectId, paper)
      await savePaper(subjectId, paper.name, extracted, {
        file: blob,
        paperId: paper.id,
        createdAt: paper.createdAt,
      })
      if (missingWarning) {
        setWarning(
          `Saved ${extracted.length} questions. Some questions may be missing (network error). Click Re-extract to try again.`,
        )
      }
      await onSaved()
      setStatus(`Saved ${paper.name}: ${extracted.length} questions.`)
    } catch (err) {
      if (isNoKeyError(err)) setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      else setError(err.message || 'Extraction failed. Check your API key and the PDF.')
      await onSaved()
    } finally {
      setNotice(null)
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="glass panel">
        <h2>Upload past papers</h2>
        <p className="muted">
          Add PDF files. Gemini reads every question and saves it to this subject.
        </p>

        {noteTopics.length > 0 && (
          <p className="muted small">
            Note topics are used as preferred labels (all questions are still extracted): {noteTopics.join(', ')}
          </p>
        )}

        <label className="field">
          <span>Allowed topics (optional, comma separated)</span>
          <input
            className="input"
            value={topicList}
            onChange={(event) => setTopicList(event.target.value)}
            placeholder="e.g. Recursion, Sorting, Graphs"
            disabled={busy}
          />
        </label>

        <label className={`upload${busy ? ' upload-busy' : ''}`}>
          <input
            type="file"
            accept="application/pdf"
            multiple
            onChange={handleFiles}
            disabled={busy}
          />
          <span>{busy ? 'Working...' : 'Choose PDF files'}</span>
        </label>

        {status && !error && <p className="status">{status}</p>}
        {notice && <p className="status">{notice}</p>}
        {error && <p className="error">{error}</p>}
        {warning && <p className="key-message">{warning}</p>}
        {keyMessage && <p className="key-message">{keyMessage}</p>}
      </div>

      <div className="glass panel">
        <h2>Uploaded papers</h2>
        {papers.length === 0 ? (
          <p className="muted">No papers yet. Upload a PDF to start.</p>
        ) : (
          <ul className="list">
            {papers.map((paper) => (
              <li key={paper.id} className="list-row">
                <div>
                  <p className="list-title">{paper.name}</p>
                  <p className="muted small">
                    {new Date(paper.createdAt).toLocaleDateString()}
                  </p>
                  {!paper.hasFile && (
                    <p className="muted small">Re-upload PDF to enable page view</p>
                  )}
                </div>
                <div className="row-actions">
                  <span className="pill">
                    {paper.questionCount} question{paper.questionCount === 1 ? '' : 's'}
                  </span>
                  {paper.hasFile && (
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() => handleReextract(paper)}
                      disabled={busy}
                    >
                      Re-extract
                    </button>
                  )}
                  {!paper.hasFile && (
                    <label
                      className={`btn btn-small${busy ? ' upload-busy' : ''}`}
                      aria-label={`Attach PDF to ${paper.name}`}
                    >
                      Attach PDF
                      <input
                        type="file"
                        accept="application/pdf"
                        onChange={(event) => handleAttachPdf(paper, event)}
                        disabled={busy}
                        hidden
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    onClick={() => handleDelete(paper)}
                    disabled={busy}
                    aria-label={`Delete ${paper.name}`}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export default ResourcesTab
