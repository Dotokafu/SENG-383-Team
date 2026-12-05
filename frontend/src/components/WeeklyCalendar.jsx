import { useState } from 'react'
import { useEvents } from '../hooks/useEvents'
import { getMonday, shiftWeek } from '../utils/week'
import AddEventModal from './AddEventModal'
import './events.css'

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function getWeekDays(mondayStr) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${mondayStr}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + i)
    return {
      name: DAY_NAMES[i],
      dateStr: d.toISOString().slice(0, 10),
      dayNum: d.getUTCDate(),
    }
  })
}

export default function WeeklyCalendar({ childId, canAddEvent = true, week, onWeekChange }) {
  const [internalMonday, setInternalMonday] = useState(() => getMonday(new Date()))
  const [refreshKey, setRefreshKey] = useState(0)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedDateForModal, setSelectedDateForModal] = useState('')

  const currentMonday = week ?? internalMonday

  function setCurrentMonday(updater) {
    const next = typeof updater === 'function' ? updater(currentMonday) : updater
    if (onWeekChange) {
      onWeekChange(next)
    } else {
      setInternalMonday(next)
    }
  }

  const { events, loading, error } = useEvents(childId, currentMonday, refreshKey)

  const weekDays = getWeekDays(currentMonday)

  function handleOpenModal(dateStr = '') {
    setSelectedDateForModal(dateStr || currentMonday)
    setIsModalOpen(true)
  }

  return (
    <div id="weekly-schedule" className="weekly-calendar-card">
      <div className="calendar-header">
        <div className="week-navigation">
          <h3>Schedule</h3>
          <button
            type="button"
            className="btn-nav"
            onClick={() => setCurrentMonday((prev) => shiftWeek(prev, -7))}
          >
            &larr; Prev
          </button>
          <button
            type="button"
            className="btn-nav"
            onClick={() => setCurrentMonday(getMonday(new Date()))}
          >
            Today
          </button>
          <button
            type="button"
            className="btn-nav"
            onClick={() => setCurrentMonday((prev) => shiftWeek(prev, 7))}
          >
            Next &rarr;
          </button>
          <span className="week-label">Week of {currentMonday}</span>
          {loading && <span className="loading-badge">loading...</span>}
        </div>

        {canAddEvent && (
          <button
            type="button"
            className="add-event-btn"
            onClick={() => handleOpenModal()}
          >
            Add event
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {/* Grid her zaman yerinde sabit kalır, boyut asla oynamaz */}
      <div className={`calendar-grid ${loading ? 'grid-loading' : ''}`}>
        {weekDays.map((day) => {
          const dayEvents = events.filter((e) => e.date === day.dateStr)
          return (
            <div key={day.dateStr} className="calendar-day-column">
              <div className="day-header">
                <span className="day-name">{day.name}</span>
                <span className="day-number">{day.dayNum}</span>
              </div>
              <div className="day-events">
                {dayEvents.length === 0 ? (
                  <span className="no-events">-</span>
                ) : (
                  dayEvents.map((evt) => (
                    <div key={evt.id} id={`event-${evt.id}`} className="event-card">
                      <span className="event-title">{evt.title}</span>
                      {evt.startTime && (
                        <span className="event-time">
                          {evt.startTime}
                          {evt.endTime ? ` - ${evt.endTime}` : ''}
                        </span>
                      )}
                      <span className="event-by">{evt.createdBy.name}</span>
                    </div>
                  ))
                )}
              </div>
              {canAddEvent && (
                <button
                  type="button"
                  className="add-day-btn"
                  title={`Add event on ${day.dateStr}`}
                  onClick={() => handleOpenModal(day.dateStr)}
                >
                  +
                </button>
              )}
            </div>
          )
        })}
      </div>

      {isModalOpen && (
        <AddEventModal
          childId={childId}
          defaultDate={selectedDateForModal}
          onClose={() => setIsModalOpen(false)}
          onCreated={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  )
}
