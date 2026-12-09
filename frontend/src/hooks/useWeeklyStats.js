import { useEffect, useState } from 'react'
import { apiFetch } from '../api'

// Loads the weekly completion statistics of a child
// (GET /api/children/:childId/stats/weekly?week=YYYY-MM-DD, FR-M7-01 and FR-M7-02).
// Change `refreshKey` to force a new request.
export function useWeeklyStats(childId, week, refreshKey = 0) {
  const [result, setResult] = useState({
    childId: null,
    week: null,
    refreshKey: null,
    stats: null,
    error: null,
  })

  useEffect(() => {
    if (childId === null) return undefined
    let active = true
    apiFetch(`/api/children/${childId}/stats/weekly?week=${week}`)
      .then((data) => {
        if (active) setResult({ childId, week, refreshKey, stats: data.stats, error: null })
      })
      .catch((err) => {
        if (active) setResult({ childId, week, refreshKey, stats: null, error: err.message })
      })
    return () => {
      active = false
    }
  }, [childId, week, refreshKey])

  const isCurrent = result.childId === childId && result.week === week
  return {
    stats: isCurrent ? result.stats : null,
    error: isCurrent ? result.error : null,
    loading: childId !== null && (!isCurrent || result.refreshKey !== refreshKey),
  }
}