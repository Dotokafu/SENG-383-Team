import { useRef, useState } from 'react'
import { apiFetch } from '../api'

// Same limit as the server (FR-M6-02). The server checks again.
const MAX_SIZE = 5 * 1024 * 1024
const ACCEPT = 'application/pdf,image/png,image/jpeg,image/gif,image/webp'

// Upload form for one child (FR-M6-01). Shows the error message of the
// server when the file is not accepted (FR-M6-02).
export default function DocumentUpload({ childId, onUploaded }) {
  const inputRef = useRef(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [uploading, setUploading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    const file = inputRef.current.files[0]
    if (!file) {
      setError('Choose a file first')
      return
    }
    if (file.size > MAX_SIZE) {
      setError('The file is too large. The maximum size is 5 MB')
      return
    }

    const body = new FormData()
    body.append('file', file)
    setUploading(true)
    try {
      await apiFetch(`/api/children/${childId}/documents`, { method: 'POST', body })
      inputRef.current.value = ''
      setSuccess(`${file.name} was uploaded`)
      onUploaded()
    } catch (err) {
      setError(err.message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <form className="document-upload" onSubmit={handleSubmit}>
      <label htmlFor="document-file">Document (PDF or image, up to 5 MB)</label>
      <input id="document-file" ref={inputRef} type="file" accept={ACCEPT} />
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {success && <p role="status">{success}</p>}
      <div>
        <button type="submit" disabled={uploading}>
          {uploading ? 'Uploading...' : 'Upload document'}
        </button>
      </div>
    </form>
  )
}
