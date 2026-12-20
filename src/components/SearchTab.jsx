import { useEffect, useMemo, useRef, useState } from 'react'
import {
  aiSearchQuestions,
  hasGeminiApiKey,
  isBusyError,
  isNetworkError,
  isNoKeyError,
  NETWORK_ERROR_MESSAGE,
  NO_GEMINI_KEY_MESSAGE,
} from '../lib/gemini.js'
import PdfPageModal from './PdfPageModal.jsx'

const EMPTY_IDS = new Set()

function sectionClass(section) {
  const key = String(section).toLowerCase()
  if (key === 'mcq') return 'badge badge-mcq'
  if (key === 'essay') return 'badge badge-essay'
  return 'badge badge-structured'
}

function keywordSearch(questions, query) {
  const needle = query.trim().toLowerCase()
  if (!needle) return []

  return questions.filter((question) => {
    const inText = question.text.toLowerCase().includes(needle)
    const inTopics = question.topics.some((topic) =>
      topic.toLowerCase().includes(needle),
    )
    const inNumber = question.question_no.toLowerCase().includes(needle)
    return inText || inTopics || inNumber
  })
}

function countPapers(results) {
  return new Set(results.map((question) => question.paperName)).size
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function addTopicToQuery(query, topic) {
  if (query.toLowerCase().includes(topic.toLowerCase())) return query
  const clean = query.trim().replace(/[,\s]+$/, '')
  return clean ? `${clean}, ${topic}` : topic
}

function removeTopicFromQuery(query, topic) {
  const parts = query
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const kept = parts.filter((part) => part.toLowerCase() !== topic.toLowerCase())
  if (kept.length !== parts.length) return kept.join(', ')

  return query
    .replace(new RegExp(`\\s*${escapeRegex(topic)}\\s*,?`, 'i'), ' ')
    .replace(/\s+/g, ' ')
    .replace(/^,\s*/, '')
    .trim()
}

function SearchTab({
  questions,
  noteTopics = [],
  storedPaperIds = EMPTY_IDS,
  initialQuery = '',
  onPresetUsed,
}) {
  const [query, setQuery] = useState(initialQuery)
  const [selectedTopics, setSelectedTopics] = useState([])
  const [results, setResults] = useState([])
  const [mode, setMode] = useState(null) // 'ai' | 'keyword' | null
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(null)
  const [keyMessage, setKeyMessage] = useState(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [paperFilter, setPaperFilter] = useState('all')
  const [pdfView, setPdfView] = useState(null)
  const cache = useRef(new Map())

  const availableTopics = useMemo(() => {
    const seen = new Set()
    const names = []
    const add = (list) => {
      for (const raw of list) {
        const name = String(raw ?? '').trim()
        if (!name) continue
        const key = name.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        names.push(name)
      }
    }
    add(noteTopics)
    add(selectedTopics)
    return names.sort((a, b) => a.localeCompare(b))
  }, [noteTopics, selectedTopics])

  const toggleTopic = (topic) => {
    const isSelected = selectedTopics.some(
      (item) => item.toLowerCase() === topic.toLowerCase(),
    )
    if (isSelected) {
      setSelectedTopics(selectedTopics.filter((item) => item.toLowerCase() !== topic.toLowerCase()))
      setQuery((current) => removeTopicFromQuery(current, topic))
    } else {
      setSelectedTopics([...selectedTopics, topic])
      setQuery((current) => addTopicToQuery(current, topic))
    }
  }

  const totalPapers = useMemo(
    () => new Set(questions.map((question) => question.paperName)).size,
    [questions],
  )

  const runSearch = async (overrideQuery) => {
    const text = typeof overrideQuery === 'string' ? overrideQuery : query
    const trimmed = text.trim() || selectedTopics.join(', ')
    if (!trimmed || loading) return

    setHasSearched(true)
    setError(null)
    setPaperFilter('all')

    if (questions.length === 0) {
      setMode('keyword')
      setResults([])
      return
    }

    if (!hasGeminiApiKey()) {
      setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      setMode('keyword')
      setResults(keywordSearch(questions, trimmed))
      return
    }
    setKeyMessage(null)

    const key = `${trimmed.toLowerCase()}::${selectedTopics
      .map((topic) => topic.toLowerCase())
      .sort()
      .join('|')}`
    const cached = cache.current.get(key)
    if (cached) {
      setMode('ai')
      setResults(cached)
      return
    }

    setLoading(true)
    setStatus(null)
    setMode('ai')
    try {
      const found = await aiSearchQuestions(trimmed, questions, selectedTopics, setStatus)
      cache.current.set(key, found)
      setResults(found)
    } catch (err) {
      if (isNoKeyError(err)) {
        setKeyMessage(NO_GEMINI_KEY_MESSAGE)
      } else if (isNetworkError(err) || err?.code === 'NETWORK_ERROR') {
        setError(NETWORK_ERROR_MESSAGE)
      } else {
        setError(
          isBusyError(err)
            ? 'AI is busy right now. Showing keyword matches instead.'
            : 'AI search failed. Showing keyword matches instead.',
        )
      }
      setMode('keyword')
      setResults(keywordSearch(questions, trimmed))
    } finally {
      setLoading(false)
      setStatus(null)
    }
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      runSearch()
    }
  }

  const runSearchRef = useRef(runSearch)
  const onPresetUsedRef = useRef(onPresetUsed)

  useEffect(() => {
    runSearchRef.current = runSearch
    onPresetUsedRef.current = onPresetUsed
  })

  useEffect(() => {
    if (!initialQuery) return
    const timer = setTimeout(() => {
      runSearchRef.current(initialQuery)
      onPresetUsedRef.current?.()
    }, 0)
    return () => clearTimeout(timer)
  }, [initialQuery])

  const paperNames = useMemo(
    () => Array.from(new Set(results.map((question) => question.paperName))).sort(),
    [results],
  )

  const visibleResults = useMemo(
    () =>
      paperFilter === 'all'
        ? results
        : results.filter((question) => question.paperName === paperFilter),
    [results, paperFilter],
  )

  const paperCount = countPapers(results)

  return (
    <div className="stack">
      <div className="glass panel">
        <h2>Search questions</h2>
        <textarea
          className="input search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={3}
          placeholder="Tell me what you studied, e.g. 'I finished thermodynamics, give me related questions'"
        />
        {availableTopics.length > 0 && (
          <details className="multiselect">
            <summary className="select">
              Studied topics{selectedTopics.length > 0 ? ` (${selectedTopics.length})` : ''}
            </summary>
            <div className="multiselect-list">
              {availableTopics.map((topic) => {
                const checked = selectedTopics.some(
                  (item) => item.toLowerCase() === topic.toLowerCase(),
                )
                return (
                  <label key={topic} className="check">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTopic(topic)}
                      disabled={loading}
                    />
                    <span>{topic}</span>
                  </label>
                )
              })}
            </div>
          </details>
        )}
        <div className="search-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => runSearch()}
            disabled={loading || !query.trim()}
          >
            {loading ? 'Searching...' : 'Search'}
          </button>
          <span className="muted small">
            Press Enter to search. Shift+Enter for a new line.
          </span>
        </div>
        {loading && (
          <p className="status">
            {status ?? 'AI is finding questions...'}
          </p>
        )}
        {error && <p className="error">{error}</p>}
        {keyMessage && <p className="key-message">{keyMessage}</p>}
      </div>

      {hasSearched && !loading && questions.length === 0 && (
        <div className="glass empty">
          <p className="muted">No questions yet. Upload a paper in Resources.</p>
        </div>
      )}

      {hasSearched && !loading && questions.length > 0 && results.length === 0 && (
        <div className="glass empty">
          <p className="muted">No related questions found. Try different words.</p>
        </div>
      )}

      {hasSearched && !loading && results.length > 0 && (
        <>
          <div className="glass panel">
            <div className="result-meta">
              <p className="strong">
                Found {results.length} question{results.length === 1 ? '' : 's'} from{' '}
                {paperCount} paper{paperCount === 1 ? '' : 's'}
              </p>
              <select
                className="select"
                value={paperFilter}
                onChange={(event) => setPaperFilter(event.target.value)}
                aria-label="Filter by paper"
              >
                <option value="all">All papers</option>
                {paperNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <p className="muted small">
              Frequency: {paperCount} of {totalPapers} paper
              {totalPapers === 1 ? '' : 's'} contain a question on this topic.
              {mode === 'keyword' ? ' (Keyword search)' : ''}
            </p>
          </div>

          {visibleResults.map((question) => {
            const hasPdf = Boolean(question.paperId) && storedPaperIds.has(question.paperId)
            return (
              <article key={question.id} className="glass question-card">
                <div className="question-head">
                  <span className="qno">Q{question.question_no}</span>
                  <span className={sectionClass(question.section)}>{question.section}</span>
                  <span className="paper-name">{question.paperName}</span>
                </div>
                <p className="question-text">{question.text}</p>
                {question.reason && <p className="ai-reason">Why: {question.reason}</p>}
                {question.has_figure && (
                  <p className="figure-note">
                    Has figure - check PDF page {question.page ?? '?'}
                  </p>
                )}
                {hasPdf ? (
                  <div className="row-actions card-actions">
                    <button
                      type="button"
                      className={`btn btn-small${question.has_figure ? ' btn-figure' : ''}`}
                      onClick={() =>
                        setPdfView({
                          paperId: question.paperId,
                          paperName: question.paperName,
                          page: question.page,
                        })
                      }
                    >
                      {question.has_figure
                        ? `Figure - view page ${question.page ?? '?'}`
                        : 'View page'}
                    </button>
                  </div>
                ) : (
                  <p className="muted small">Re-upload PDF to enable page view</p>
                )}
                {question.topics.length > 0 && (
                  <div className="chips">
                    {question.topics.map((topic) => (
                      <span key={topic} className="chip">
                        {topic}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            )
          })}
        </>
      )}

      {pdfView && (
        <PdfPageModal
          paperId={pdfView.paperId}
          paperName={pdfView.paperName}
          page={pdfView.page}
          onClose={() => setPdfView(null)}
        />
      )}
    </div>
  )
}

export default SearchTab
