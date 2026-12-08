import { useState } from 'react'
import EntryForm from './EntryForm'

// Entries, newest first. Only the author (a specialist) sees the Edit button.
export default function EntryList({ entries, childId, currentUserId, canEdit, onChanged }) {
  const [editingId, setEditingId] = useState(null)

  if (entries.length === 0) return <p>No entries yet.</p>

  return (
    <ul className="entry-list">
      {entries.map((entry) => (
        <li key={entry.id} className="entry-item">
          {editingId === entry.id ? (
            <EntryForm
              childId={childId}
              entry={entry}
              onCancel={() => setEditingId(null)}
              onSaved={() => {
                setEditingId(null)
                onChanged()
              }}
            />
          ) : (
            <>
              <div className="entry-meta">
                <strong>{entry.entryDate}</strong> · {entry.author.name}
                {entry.edited && <span className="entry-edited">Edited</span>}
              </div>
              <p className="entry-content">{entry.content}</p>
              {canEdit && entry.author.id === currentUserId && (
                <button type="button" onClick={() => setEditingId(entry.id)}>
                  Edit
                </button>
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  )
}