import { useState } from 'react'
import { useChildren } from '../hooks/useChildren'
import { useDocuments } from '../hooks/useDocuments'
import DocumentList from './DocumentList'
import DocumentUpload from './DocumentUpload'
import './documents.css'

// Documents page part for the parent and linked specialists (M6).
// The child never gets this panel (FR-M6-05).
export default function DocumentsPanel() {
  const { children, loading, error } = useChildren()
  const [selectedId, setSelectedId] = useState(null)

  const childId = selectedId ?? (children.length > 0 ? children[0].id : null)
  const { documents, loading: docsLoading, error: docsError, reload } = useDocuments(childId)

  if (loading) return <p>Loading...</p>
  if (error) {
    return (
      <p role="alert" className="form-error">
        {error}
      </p>
    )
  }
  if (children.length === 0) return null

  return (
    <div className="documents-panel">
      <h3>Documents</h3>
      {children.length > 1 && (
        <div className="child-select">
          <label htmlFor="documents-child-select">Show documents for</label>
          <select
            id="documents-child-select"
            value={childId}
            onChange={(e) => setSelectedId(Number(e.target.value))}
          >
            {children.map((child) => (
              <option key={child.id} value={child.id}>
                {child.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <DocumentUpload childId={childId} onUploaded={reload} />

      {docsLoading && <p>Loading documents...</p>}
      {docsError && (
        <p role="alert" className="form-error">
          {docsError}
        </p>
      )}
      {!docsLoading && !docsError && <DocumentList documents={documents} childId={childId} />}
    </div>
  )
}
