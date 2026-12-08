import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../api'

// Loads the entries of one child (FR-M5-03). Call reload() after a change.
export function useEntries(childId) {
  const [refreshKey, setRefreshKey] = useState(0)
  const key = `${childId}:${refreshKey}`
  const [result, setResult] = useState({ key: null, entries: [], error: '' })

  useEffect(() => {
    if (!childId) return undefined
    let cancelled = false
    apiFetch(`/api/children/${childId}/entries`)
      .then((data) => {
        if (!cancelled) setResult({ key, entries: data.entries, error: '' })
      })
      .catch((err) => {
        if (!cancelled) setResult({ key, entries: [], error: err.message })
      })
    return () => {
      cancelled = true
    }
  }, [childId, key])

  const reload = useCallback(() => setRefreshKey((n) => n + 1), [])
  const loading = Boolean(childId) && result.key !== key

  return { entries: result.entries, loading, error: result.error, reload }
}