import { useEffect, useState } from 'react'
import { getPaperFileRecord } from '../lib/db.js'

function PdfPageModal({ paperId, paperName, page, onClose }) {
  const [url, setUrl] = useState(null)
  const [mode, setMode] = useState('pdf')
  const [label, setLabel] = useState(page ? `page ${page}` : '')
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl = null

    async function load() {
      try {
        const record = await getPaperFileRecord(paperId)
        if (cancelled) return
        if (!record) {
          setError('The file is not stored for this paper.')
          return
        }

        const kind = record.kind ?? 'pdf'
        const pageNumber =
          Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : null

        if (kind === 'images') {
          const images = Array.isArray(record.images) ? record.images : []
          if (images.length === 0) {
            setError('The images are not stored for this paper.')
            return
          }
          const index =
            pageNumber && pageNumber <= images.length ? pageNumber - 1 : 0
          objectUrl = URL.createObjectURL(images[index])
          setMode('image')
          setLabel(`image ${index + 1}`)
          setUrl(objectUrl)
          return
        }

        if (kind !== 'pdf') {
          setError('Page view is only available for PDFs and images.')
          return
        }

        objectUrl = URL.createObjectURL(record.blob)
        setMode('pdf')
        setLabel(pageNumber ? `page ${pageNumber}` : '')
        setUrl(pageNumber ? `${objectUrl}#page=${pageNumber}` : objectUrl)
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load the file.')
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
      aria-label={`${mode === 'image' ? 'Image' : 'PDF page'} ${page ?? ''}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="glass modal">
        <div className="modal-head">
          <p className="strong">
            {paperName}
            {label ? ` - ${label}` : ''}
          </p>
          <button type="button" className="btn btn-small" onClick={onClose}>
            Close
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {!error && !url && (
          <p className="muted">{mode === 'image' ? 'Loading image...' : 'Loading PDF...'}</p>
        )}
        {url && mode === 'pdf' && (
          <iframe
            className="pdf-frame"
            src={url}
            title={`${paperName} PDF page ${page ?? ''}`}
          />
        )}
        {url && mode === 'image' && (
          <div className="pdf-image-wrap">
            <img
              className="pdf-image"
              src={url}
              alt={`${paperName} image ${page ?? 1}`}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export default PdfPageModal
