import { useMemo, useState } from 'react'
import PdfPageModal from './PdfPageModal.jsx'

const EMPTY_IDS = new Set()

function shuffle(items) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function PracticeTab({ questions, storedPaperIds = EMPTY_IDS }) {
  const order = useMemo(() => shuffle(questions), [questions])
  const [index, setIndex] = useState(0)
  const [pdfView, setPdfView] = useState(null)

  if (order.length === 0) {
    return (
      <div className="glass empty">
        <h2>Nothing to practise</h2>
        <p className="muted">Upload a paper in Resources first.</p>
      </div>
    )
  }

  const safeIndex = index % order.length
  const question = order[safeIndex]
  const hasPdf = Boolean(question.paperId) && storedPaperIds.has(question.paperId)

  return (
    <div className="stack">
      <div className="glass question-card practice">
        <div className="question-head">
          <span className="qno">Q{question.question_no}</span>
          <span className="badge">{question.section}</span>
          {question.has_figure && <span className="badge badge-figure">Figure</span>}
          <span className="paper-name">{question.paperName}</span>
          {question.page && <span className="paper-name">Page {question.page}</span>}
        </div>

        <p className="question-text practice-text">{question.text}</p>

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
      </div>

      <div className="practice-bar">
        <span className="muted">
          {safeIndex + 1} / {order.length}
        </span>
        <button
          className="btn btn-primary"
          onClick={() => setIndex((value) => (value + 1) % order.length)}
        >
          Next
        </button>
      </div>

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

export default PracticeTab
