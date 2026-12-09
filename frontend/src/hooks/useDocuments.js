import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../api'

// Loads the documents of one child (FR-M6-03). Call reload() after an upload.
export function useDocuments(childId) {
  const [refreshKey, setRefreshKey] = useState(0)
  const key = `${childId}:${refreshKey}`
  const [result, setResult] = useState({ key: null, documents: [], error: '' })

  useEffect(() => {
    if (!childId) return undefined
    let cancelled = false
    apiFetch(`/api/children/${childId}/documents`)
      .then((data) => {
        if (!cancelled) setResult({ key, documents: data.documents, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, documents: [], error: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [childId, key])

  const reload = useCallback(() => setRefreshKey((n) => n + 1), [])
  const loading = Boolean(childId) && result.key !== key

  return { documents: result.documents, loading, error: result.error, reload }
}
