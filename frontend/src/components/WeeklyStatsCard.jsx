import { useWeeklyStats } from '../hooks/useWeeklyStats'
import './stats.css'

function areaLabel(area) {
  return area.charAt(0).toUpperCase() + area.slice(1)
}

// One progress bar: the completion rate of all tasks or of one area.
function RateBar({ name, stat }) {
  const percent = stat.rate === null ? 0 : stat.rate
  return (
    <div className="stats-row" data-testid="stats-row">
      <div className="stats-row-head">
        <span className="stats-name">{name}</span>
        <span className="stats-value">
          {stat.rate === null ? 'No tasks' : `${stat.rate}% (${stat.done}/${stat.assigned})`}
        </span>
      </div>
      <div
        className="stats-bar"
        role="progressbar"
        aria-label={`${name} completion rate`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="stats-bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

// Weekly task completion of the chosen child, in total and by development
// area (M7). Shown to the parent and to linked specialists.
export default function WeeklyStatsCard({ childId, week, refreshKey = 0 }) {
  const { stats, error, loading } = useWeeklyStats(childId, week, refreshKey)

  return (
    <section className="stats-card" aria-label="Weekly statistics" data-testid="weekly-stats-card">
      <div className="stats-header">
        <h3>Weekly statistics</h3>
        <span className="stats-week">Week of {week}</span>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {loading && !stats && <p>Loading statistics...</p>}

      {stats && !stats.hasTasks && (
        <p data-testid="stats-empty">0 tasks were due this week.</p>
      )}

      {stats && stats.hasTasks && (
        <>
          <RateBar name="All tasks" stat={stats.total} />
          <h4>By development area</h4>
          {stats.byArea.map((item) => (
            <RateBar key={item.area} name={areaLabel(item.area)} stat={item} />
          ))}
        </>
      )}
    </section>
  )
}