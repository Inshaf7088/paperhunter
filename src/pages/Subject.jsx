import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  deleteSubject,
  getSubject,
  listNotes,
  listPapers,
  listQuestions,
  listStoredPaperIds,
} from '../lib/db.js'
import { DeleteSubjectDialog } from '../components/SubjectDialogs.jsx'
import ResourcesTab from '../components/ResourcesTab.jsx'
import NotesTab from '../components/NotesTab.jsx'
import SearchTab from '../components/SearchTab.jsx'
import FrequencyTab from '../components/FrequencyTab.jsx'
import PracticeTab from '../components/PracticeTab.jsx'

const TABS = [
  { id: 'resources', label: 'Resources' },
  { id: 'notes', label: 'Notes' },
  { id: 'search', label: 'Search' },
  { id: 'frequency', label: 'Frequency' },
  { id: 'practice', label: 'Practice' },
]

function Subject() {
  const { subjectId } = useParams()
  const navigate = useNavigate()
  const [subject, setSubject] = useState(null)
  const [papers, setPapers] = useState([])
  const [questions, setQuestions] = useState([])
  const [notes, setNotes] = useState([])
  const [storedPaperIds, setStoredPaperIds] = useState(() => new Set())
  const [tab, setTab] = useState('resources')
  const [searchPreset, setSearchPreset] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    try {
      const [nextSubject, nextPapers, nextQuestions, nextNotes, nextFileIds] =
        await Promise.all([
          getSubject(subjectId),
          listPapers(subjectId),
          listQuestions(subjectId),
          listNotes(subjectId),
          listStoredPaperIds(),
        ])
      setSubject(nextSubject ?? null)
      setPapers(nextPapers)
      setQuestions(nextQuestions)
      setNotes(nextNotes)
      setStoredPaperIds(new Set(nextFileIds))
      setError(null)
    } catch (err) {
      setError(err.message || 'Could not load this subject.')
    } finally {
      setLoading(false)
    }
  }, [subjectId])

  useEffect(() => {
    load()
  }, [load])

  async function handleDelete() {
    setDeleting(true)
    setError(null)
    try {
      await deleteSubject(subjectId)
      setShowDelete(false)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message || 'Could not delete the subject.')
      setDeleting(false)
    }
  }

  const noteTopics = useMemo(() => {
    const seen = new Set()
    const names = []
    for (const note of notes) {
      for (const item of note.topics ?? []) {
        const name = String(item?.topic ?? '').trim()
        if (!name) continue
        const key = name.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        names.push(name)
      }
    }
    return names
  }, [notes])

  if (loading) {
    return <p className="muted">Loading...</p>
  }

  if (!subject) {
    return (
      <div className="glass empty">
        <h2>Subject not found</h2>
        <Link to="/" className="btn btn-primary">
          Back to subjects
        </Link>
      </div>
    )
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <Link to="/" className="crumb">
            &larr; Subjects
          </Link>
          <h1>{subject.name}</h1>
          <p className="muted">
            {papers.length} paper{papers.length === 1 ? '' : 's'} &middot; {questions.length}{' '}
            question{questions.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <nav className="tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`tab${tab === item.id ? ' tab-active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === 'resources' && (
        <ResourcesTab
          subjectId={subjectId}
          papers={papers}
          noteTopics={noteTopics}
          onSaved={load}
        />
      )}
      {tab === 'notes' && (
        <NotesTab subjectId={subjectId} notes={notes} onChanged={load} />
      )}
      {tab === 'search' && (
        <SearchTab
          questions={questions}
          noteTopics={noteTopics}
          storedPaperIds={storedPaperIds}
          initialQuery={searchPreset}
          onPresetUsed={() => setSearchPreset('')}
        />
      )}
      {tab === 'frequency' && (
        <FrequencyTab
          questions={questions}
          onTopicClick={(topic) => {
            setSearchPreset(topic)
            setTab('search')
          }}
        />
      )}
      {tab === 'practice' && (
        <PracticeTab questions={questions} storedPaperIds={storedPaperIds} />
      )}

      <div className="glass danger-zone">
        <div>
          <p className="strong">Danger zone</p>
          <p className="muted small">
            Delete this subject and all its papers, questions, notes and stored files.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => setShowDelete(true)}
        >
          Delete subject
        </button>
      </div>

      {showDelete && (
        <DeleteSubjectDialog
          subject={subject}
          counts={{
            papers: papers.length,
            questions: questions.length,
            notes: notes.length,
          }}
          onConfirm={handleDelete}
          onClose={() => setShowDelete(false)}
          busy={deleting}
        />
      )}
    </section>
  )
}

export default Subject
