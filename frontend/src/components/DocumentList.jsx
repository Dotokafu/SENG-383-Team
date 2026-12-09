import { useState } from 'react'
import { apiDownload } from '../api'

const TYPE_LABELS = {
  'application/pdf': 'PDF',
  'image/png': 'PNG image',
  'image/jpeg': 'JPEG image',
  'image/gif': 'GIF image',
  'image/webp': 'WebP image',
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-CA')
}

// Documents of a child, newest first: name, type, uploader and date (FR-M6-03)
// with a download button (FR-M6-04).
export default function DocumentList({ documents, childId }) {
  const [error, setError] = useState('')

  if (documents.length === 0) return <p>No documents yet.</p>

  async function handleDownload(doc) {
    setError('')
    try {
      await apiDownload(`/api/children/${childId}/documents/${doc.id}/download`, doc.name)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <table className="document-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Type</th>
            <th>Uploaded by</th>
            <th>Date</th>
            <th>Download</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <tr key={doc.id}>
              <td>
                {doc.name} <span className="document-size">({formatSize(doc.sizeBytes)})</span>
              </td>
              <td>{TYPE_LABELS[doc.type] || doc.type}</td>
              <td>{doc.uploadedBy.name}</td>
              <td>{formatDate(doc.uploadedAt)}</td>
              <td>
                <button
                  type="button"
                  aria-label={`Download ${doc.name}`}
                  onClick={() => handleDownload(doc)}
                >
                  Download
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
