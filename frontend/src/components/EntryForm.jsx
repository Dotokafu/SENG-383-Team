import { useState } from 'react'
import { apiFetch } from '../api'

// Local date as YYYY-MM-DD (toISOString would use UTC).
function today() {
  return new Date().toLocaleDateString('en-CA')
}

// Adds a new entry (FR-M5-01) or, when `entry` is given, edits it (FR-M5-02).
export default function EntryForm({ childId, entry, onSaved, onCancel }) {
  const editing = Boolean(entry)
  const [entryDate, setEntryDate] = useState(entry ? entry.entryDate : today())
  const [content, setContent] = useState(entry ? entry.content : '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const path = editing
        ? `/api/children/${childId}/entries/${entry.id}`
        : `/api/children/${childId}/entries`
      await apiFetch(path, {
        method: editing ? 'PUT' : 'POST',
        body: { entryDate, content },
      })
      if (!editing) setContent('')
      onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const idSuffix = editing ? `-${entry.id}` : ''

  return (
    <form className="entry-form" onSubmit={handleSubmit}>
      <div>
        <label htmlFor={`entry-date${idSuffix}`}>Date</label>
        <input
          id={`entry-date${idSuffix}`}
          type="date"
          value={entryDate}
          onChange={(e) => setEntryDate(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`entry-content${idSuffix}`}>Observation</label>
        <textarea
          id={`entry-content${idSuffix}`}
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="entry-actions">
        <button type="submit" disabled={saving}>
          {editing ? 'Save changes' : 'Add entry'}
        </button>
        {editing && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}