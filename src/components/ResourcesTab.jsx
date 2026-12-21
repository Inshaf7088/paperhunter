import { useState } from 'react'
import {
  extractQuestions,
  hasGeminiApiKey,
  isNoKeyError,
  NO_GEMINI_KEY_MESSAGE,
} from '../lib/gemini.js'
import {
  deletePaper,
  getPaperFileRecord,
  savePaper,
  savePaperFile,
} from '../lib/db.js'
import {
  ACCEPT_ATTRIBUTE,
  DOCX_HINT,
  UNSUPPORTED_FILE_MESSAGE,
  UPLOAD_HINT,
  groupFiles,
  recordToSource,
  sourceToRecord,
} from '../lib/files.js'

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

    const { groups, unsupported } = groupFiles(files)
    const allowedTopics = getAllowedTopics()

    setBusy(true)
    setError(null)
    setWarning(null)
    setNotice(null)

    if (unsupported.length > 0) {
      setError(UNSUPPORTED_FILE_MESSAGE)
    }

    try {
      for (const source of groups) {
        const paperName = source.name
        const label = source.fileName
        setStatus(`Extracting ${label}...`)
        const { questions: extracted, warning: missingWarning } = await extractQuestions(
          source,
          paperName,
          allowedTopics,
          setNotice,
        )
        setNotice('Saving...')
        await savePaper(subjectId, paperName, extracted, {
          storedFile: sourceToRecord(source),
        })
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
      else setError(err.message || 'Extraction failed. Check your API key and the file.')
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

  async function handleAttachFile(paper, event) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length === 0) return

    const { groups, unsupported } = groupFiles(files)
    if (unsupported.length > 0 && groups.length === 0) {
      setError(UNSUPPORTED_FILE_MESSAGE)
      return
    }
    const source = groups.find((group) => group.kind === 'images') ?? groups[0]
    if (groups.length > 1) {
      setError('Attach one file, or several images as one paper.')
      return
    }

    setBusy(true)
    setError(null)
    setStatus(`Attaching file to ${paper.name}...`)

    try {
      const record = sourceToRecord(source)
      await savePaperFile(paper.id, subjectId, record.fileName, record.blob, {
        kind: record.kind,
        ...(record.images ? { images: record.images } : {}),
      })
      await onSaved()
      setStatus(
        record.kind === 'pdf' || record.kind === 'images'
          ? `Attached file to ${paper.name}. Page view is now available.`
          : `Attached file to ${paper.name}. Re-extract is now available.`,
      )
    } catch (err) {
      setError(err.message || 'Could not attach the file.')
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
      const record = await getPaperFileRecord(paper.id)
      const source = recordToSource(record)
      if (!source) {
        setError('The file is not stored. Upload the paper again.')
        return
      }

      const allowedTopics = getAllowedTopics()
      setStatus(`Re-extracting ${paper.name}...`)
      const { questions: extracted, warning: missingWarning } = await extractQuestions(
        source,
        paper.name,
        allowedTopics,
        setNotice,
      )

      setNotice('Saving...')
      await deletePaper(subjectId, paper)
      await savePaper(subjectId, paper.name, extracted, {
        storedFile: sourceToRecord(source),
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
      else setError(err.message || 'Extraction failed. Check your API key and the file.')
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
          {UPLOAD_HINT}. Gemini reads every question and saves it to this subject.
        </p>
        <p className="muted small">{DOCX_HINT}</p>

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
            accept={ACCEPT_ATTRIBUTE}
            multiple
            onChange={handleFiles}
            disabled={busy}
          />
          <span>{busy ? 'Working...' : 'Choose files'}</span>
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
          <p className="muted">No papers yet. Upload a paper to start.</p>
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
                    <p className="muted small">Attach the file to enable page view</p>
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
                      aria-label={`Attach file to ${paper.name}`}
                    >
                      Attach file
                      <input
                        type="file"
                        accept={ACCEPT_ATTRIBUTE}
                        multiple
                        onChange={(event) => handleAttachFile(paper, event)}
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
