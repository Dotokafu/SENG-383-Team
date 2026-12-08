import { useState } from 'react'
import { useAuth } from '../auth/authContext'
import { useChildren } from '../hooks/useChildren'
import { useEntries } from '../hooks/useEntries'
import EntryForm from './EntryForm'
import EntryList from './EntryList'
import './entries.css'

// Specialist entries of a child. The parent only reads them; a linked
// specialist also adds entries and edits their own (M5).
export default function EntriesPanel() {
  const { user } = useAuth()
  const { children, loading, error } = useChildren()
  const [selectedId, setSelectedId] = useState(null)

  const childId = selectedId ?? (children.length > 0 ? children[0].id : null)
  const { entries, loading: entriesLoading, error: entriesError, reload } = useEntries(childId)
  const isSpecialist = user.role === 'specialist'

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
    <div className="entries-panel">
      <h3>Specialist entries</h3>
      {children.length > 1 && (
        <div className="child-select">
          <label htmlFor="entries-child-select">Show entries for</label>
          <select
            id="entries-child-select"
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

      {isSpecialist && <EntryForm childId={childId} onSaved={reload} />}

      {entriesLoading && <p>Loading entries...</p>}
      {entriesError && (
        <p role="alert" className="form-error">
          {entriesError}
        </p>
      )}
      {!entriesLoading && !entriesError && (
        <EntryList
          entries={entries}
          childId={childId}
          currentUserId={user.id}
          canEdit={isSpecialist}
          onChanged={reload}
        />
      )}
    </div>
  )
}