import { coverPhoto } from './photos'
import {
  ChevronRight,
  BookOpen,
  Palette,
  FlaskConical,
  Calculator,
  Landmark,
  Languages,
  Notebook,
  Orbit,
  SlidersHorizontal,
  Check,
  CalendarDays,
} from 'lucide-react'
const types = [
  [/math|calculus|algebra|geometry/i, Calculator, '#3454bd', '#e8edff'],
  [/english|literature|writing/i, BookOpen, '#986032', '#f9ebd9'],
  [/chem|biology|science/i, FlaskConical, '#346b96', '#e6eff9'],
  [/history|government|economics/i, Landmark, '#755794', '#eee8f7'],
  [/art|design/i, Palette, '#a94e46', '#fbe8e2'],
  [/spanish|french|language/i, Languages, '#35717d', '#dbf0f1'],
  [/physics/i, Orbit, '#825262', '#f3e6eb'],
  [/.*/, Notebook, '#536353', '#e9ede6'],
]
function style(c) {
  return types.find(([r]) => r.test(c.name))
}
function due(d) {
  const today = new Date(),
    tomorrow = new Date()
  tomorrow.setDate(today.getDate() + 1)
  const day = d.toDateString()
  return day === today.toDateString()
    ? 'Today'
    : day === tomorrow.toDateString()
      ? 'Tomorrow'
      : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
export default function Dashboard({
  courses,
  prefs,
  customize,
  agenda,
  retry,
  completed,
  toggle,
  tab,
  setTab,
  preview,
}) {
  const visible = courses.filter((c) => !prefs.hidden[c.id])
  const tasks = (key) => (agenda?.[key] || []).filter((a) => !prefs.hidden[a.course_id])
  const taskKey = (a) =>
    a.key || a.html_url || [a.course_id, a.assignment_id || a.assignment_name, a.due_at].join('/')
  const done = (a) => Boolean(completed[taskKey(a)])
  const rows = tasks(tab).sort((a, b) => Number(done(a)) - Number(done(b)))
  return (
    <>
      <div
        className="cover"
        style={{ backgroundImage: 'url(' + JSON.stringify(coverPhoto(prefs.background)) + ')' }}
      >
        <div>
          <p>
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
          <h1>Overview</h1>
          <button className="jump" onClick={() => document.getElementById('agenda').focus()}>
            <CalendarDays size={15} /> Agenda
          </button>
        </div>
      </div>
      <div className="dashboard">
        <section>
          <div className="section-head">
            <h2>My courses</h2>
            <button onClick={customize}>
              <SlidersHorizontal size={16} /> Customize
            </button>
          </div>
          <div className="ledger">
            {visible.map((c) => {
              const [, Icon, color, background] = style(c)
              return (
                <a
                  key={c.id}
                  href={'#course/' + c.id}
                  className="course"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') preview(c.id)
                  }}
                  onPointerLeave={() => preview(null)}
                  onBlur={() => preview(null)}
                  onFocus={() => preview(c.id)}
                >
                  <span className="subject" style={{ background, color }}>
                    <Icon size={21} />
                  </span>
                  <strong>{prefs.names[c.id] || c.name}</strong>
                  <span className="percent">
                    {c.current_score == null ? '—' : Number(c.current_score).toFixed(2) + '%'}
                  </span>
                  <b>{c.current_grade || '—'}</b>
                  <ChevronRight size={17} />
                </a>
              )
            })}
            {!visible.length && (
              <p className="notice">
                {courses.length
                  ? 'All courses are hidden. Use Customize to show them.'
                  : 'No active courses.'}
              </p>
            )}
          </div>
        </section>
        <section id="agenda" tabIndex={-1}>
          <div className="section-head">
            <h2>Agenda</h2>
            <CalendarDays size={19} />
          </div>
          <div className="ledger agenda">
            <div className="tabs">
              {['upcoming', 'overdue'].map((key) => (
                <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
                  {key}
                  <span>{agenda?.[key] ? tasks(key).filter((a) => !done(a)).length : '–'}</span>
                </button>
              ))}
            </div>
            {!agenda ? (
              <p role="status" className="notice">
                Loading assignments…
              </p>
            ) : (
              <>
                {(agenda.error || agenda.partial) && (
                  <div className="notice">
                    Couldn’t load {agenda.partial ? 'all' : 'your'} assignments.{' '}
                    <button onClick={retry}>Try again</button>
                  </div>
                )}
                {!rows.length && !agenda.error && !agenda.partial && (
                  <p className="notice">No {tab} assignments.</p>
                )}
                {rows.map((a) => {
                  const date = new Date(a.due_at)
                  const course = courses.find((c) => c.id === a.course_id)
                  const key = taskKey(a)
                  return (
                    <div key={key} className={'task ' + (done(a) ? 'done' : '')}>
                      <button
                        role="checkbox"
                        aria-checked={done(a)}
                        aria-label={'Complete ' + a.assignment_name}
                        onClick={() => toggle(key)}
                      >
                        <span>{done(a) && <Check size={13} />}</span>
                      </button>
                      <a
                        href={/^https:\/\//i.test(a.html_url) ? a.html_url : '#course/' + a.course_id}
                        target={a.html_url?.startsWith('http') ? '_blank' : undefined}
                        rel="noreferrer"
                      >
                        <div>
                          <strong>{a.assignment_name}</strong>
                          <small>
                            <i style={{ background: style(course || { name: '' })[2] }} />
                            {prefs.names[a.course_id] || a.course_name}
                          </small>
                        </div>
                        <time className={tab === 'overdue' ? 'late' : ''} title={date.toLocaleString()}>
                          {due(date)}
                          <small>
                            {a.is_locked
                              ? 'Locked'
                              : date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                          </small>
                        </time>
                      </a>
                    </div>
                  )
                })}
              </>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
