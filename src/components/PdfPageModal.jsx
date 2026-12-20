import { useEffect, useState } from 'react'
import { getPaperFile } from '../lib/db.js'

function PdfPageModal({ paperId, paperName, page, onClose }) {
  const [url, setUrl] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl = null

    async function load() {
      try {
        const blob = await getPaperFile(paperId)
        if (cancelled) return
        if (!blob) {
          setError('The PDF is not stored for this paper.')
          return
        }
        objectUrl = URL.createObjectURL(blob)
        const pageNumber = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : null
        setUrl(pageNumber ? `${objectUrl}#page=${pageNumber}` : objectUrl)
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load the PDF.')
      }
    }

    load()

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [paperId, page])

  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`PDF page ${page ?? ''}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="glass modal">
        <div className="modal-head">
          <p className="strong">
            {paperName}
            {page ? ` - page ${page}` : ''}
          </p>
          <button type="button" className="btn btn-small" onClick={onClose}>
            Close
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {!error && !url && <p className="muted">Loading PDF...</p>}
        {url && (
          <iframe
            className="pdf-frame"
            src={url}
            title={`${paperName} PDF page ${page ?? ''}`}
          />
        )}
      </div>
    </div>
  )
}

export default PdfPageModal
