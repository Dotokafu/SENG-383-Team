import { useState } from 'react'
import { apiFetch } from '../api'
import './summary.css'

function getSourceRecordMeta(rec) {
  if (rec.type === 'event') {
    return {
      href: `#event-${rec.id}`,
      typeLabel: 'Event',
      label: rec.title || `Event #${rec.id}`,
    }
  }
  if (rec.type === 'task') {
    return {
      href: `#task-${rec.id}`,
      typeLabel: 'Task',
      label: rec.title || `Task #${rec.id}`,
    }
  }
  return {
    href: `#entry-${rec.id}`,
    typeLabel: 'Entry',
    label: `Observation entry #${rec.id}`,
  }
}

export default function AiSummaryCard({ childId, week }) {
  const [summaryState, setSummaryState] = useState(null)
  const [errorState, setErrorState] = useState(null)
  const [loading, setLoading] = useState(false)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [feedbackError, setFeedbackError] = useState(null)

  const summary =
    summaryState && summaryState.childId === childId && summaryState.week === week
      ? summaryState.data
      : null
  const error =
    errorState && errorState.childId === childId && errorState.week === week
      ? errorState.message
      : null

  async function handleGenerate() {
    if (childId == null || loading) return
    setLoading(true)
    setErrorState(null)
    setFeedbackError(null)
    try {
      const data = await apiFetch(`/api/children/${childId}/summaries`, {
        method: 'POST',
        body: { week },
      })
      setSummaryState({ childId, week, data })
    } catch (err) {
      setErrorState({
        childId,
        week,
        message: err.message || 'Failed to generate AI summary',
      })
    } finally {
      setLoading(false)
    }
  }

  async function handleFeedback(value) {
    if (!summary || feedbackLoading) return
    setFeedbackLoading(true)
    setFeedbackError(null)
    try {
      const updated = await apiFetch(`/api/summaries/${summary.id}/feedback`, {
        method: 'POST',
        body: { feedback: value },
      })
      setSummaryState({ childId, week, data: updated })
    } catch (err) {
      setFeedbackError(err.message || 'Failed to submit feedback')
    } finally {
      setFeedbackLoading(false)
    }
  }

  const sourceRecords = Array.isArray(summary?.sourceRecords) ? summary.sourceRecords : []

  return (
    <section
      className="ai-summary-card"
      aria-label="AI Weekly Summary"
      data-testid="ai-summary-card"
    >
      <div className="ai-summary-header">
        <div className="ai-summary-title-group">
          <h3>AI Weekly Summary</h3>
          <span className="week-label">Week of {week}</span>
          {summary?.aiGenerated && (
            <span className="ai-generated-badge" data-testid="ai-generated-badge">
              AI-generated
            </span>
          )}
        </div>
        <button
          type="button"
          className="ai-summary-btn"
          onClick={handleGenerate}
          disabled={loading || childId == null}
        >
          {loading ? 'Generating...' : summary ? 'Regenerate summary' : 'Generate summary'}
        </button>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {!summary && !loading && !error && (
        <p className="ai-summary-meta">
          Generate an AI-assisted overview of events, tasks, and observation entries for Week of{' '}
          {week}.
        </p>
      )}

      {summary && (
        <>
          <p className="ai-summary-meta">
            Generated for {summary.role} view. Informational only — does not make decisions,
            diagnoses, or treatment recommendations.
          </p>

          <div className="ai-summary-text" data-testid="ai-summary-text">
            {summary.text}
          </div>

          <div className="source-records-section" data-testid="ai-summary-sources">
            <h4>Source records ({sourceRecords.length})</h4>
            {sourceRecords.length === 0 ? (
              <p className="ai-summary-meta">No source records recorded for this week.</p>
            ) : (
              <ul className="source-records-list">
                {sourceRecords.map((rec) => {
                  const meta = getSourceRecordMeta(rec)
                  return (
                    <li key={`${rec.type}-${rec.id}`} className="source-record-item">
                      <span className="source-type-tag">{meta.typeLabel}</span>
                      <a className="source-record-link" href={meta.href}>
                        {meta.label}
                      </a>
                      {rec.type === 'task' && rec.status && (
                        <span className={`badge badge-${rec.status}`}>
                          {rec.status === 'done' ? 'Done' : 'Open'}
                        </span>
                      )}
                      {rec.date && <span className="source-record-date">{rec.date}</span>}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="ai-summary-feedback">
            <span>Was this summary helpful?</span>
            <button
              type="button"
              className={`feedback-btn ${summary.feedback === 'helpful' ? 'feedback-btn-active' : ''}`}
              aria-pressed={summary.feedback === 'helpful'}
              disabled={feedbackLoading}
              onClick={() => handleFeedback('helpful')}
            >
              Helpful
            </button>
            <button
              type="button"
              className={`feedback-btn ${summary.feedback === 'incorrect' ? 'feedback-btn-active' : ''}`}
              aria-pressed={summary.feedback === 'incorrect'}
              disabled={feedbackLoading}
              onClick={() => handleFeedback('incorrect')}
            >
              Incorrect
            </button>
            {summary.feedback && (
              <span className="feedback-status">Marked as {summary.feedback}</span>
            )}
          </div>

          {feedbackError && (
            <p role="alert" className="form-error">
              {feedbackError}
            </p>
          )}
        </>
      )}
    </section>
  )
}
