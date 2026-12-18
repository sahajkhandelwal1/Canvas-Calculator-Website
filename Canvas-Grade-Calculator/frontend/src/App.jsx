import { lazy, Suspense, useEffect, useState, useRef } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { ArrowLeft, ChevronDown, LogOut, MessageSquare, SlidersHorizontal } from 'lucide-react'
import Login, { Brand } from './Login'
import Dashboard from './Dashboard'
import { Modal } from './Modal'
import { createCanvasClient } from './canvas'
import { demo } from './demo'
import './App.css'
const Preferences = lazy(() => import('./Preferences'))
const Gradebook = lazy(() => import('./Gradebook'))
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}
const keys = {
  order: 'courseOrder',
  hidden: 'hiddenCourses',
  names: 'customCourseNames',
  background: 'backgroundImage',
}
function preferences(sample) {
  return Object.fromEntries(
    Object.entries(keys).map(([k, key]) => [
      k,
      k === 'background' ? (sample ? '' : localStorage.getItem(key) || '') : sample ? {} : read(key),
    ]),
  )
}
function Feedback({ user }) {
  const [state, set] = useState('')
  if (state === 'sent') return <p role="status">Thanks for your feedback.</p>
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        const feedback = e.target.elements.feedback.value.trim()
        if (!feedback) return
        set('sending')
        try {
          const res = await fetch('/api/feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ feedback, email: user.name, userId: user.id }),
          })
          set(res.ok ? 'sent' : 'failed')
        } catch {
          set('failed')
        }
      }}
    >
      <textarea
        required
        name="feedback"
        rows={6}
        placeholder="What could we improve?"
        aria-label="Feedback"
      />
      {state === 'failed' && <p role="alert">Couldn’t send feedback. Please try again.</p>}
      <button className="primary" disabled={state === 'sending'}>
        Send feedback
      </button>
    </form>
  )
}
function Course({ course, courses, names, client }) {
  const [data, setData] = useState(null),
    [scheme, setScheme] = useState(null),
    [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    import('./Gradebook')
    setData(null)
    client
      .course(course.id)
      .then((d) => {
        if (active) setData(d)
      })
      .catch(() => {
        if (active) setData({ error: true })
      })
    client
      .scheme(course.id)
      .then((s) => {
        if (active) setScheme(s)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [client, course.id, attempt])
  return (
    <>
      <div className="course-nav">
        <a href="#courses">
          <ArrowLeft size={16} /> Overview
        </a>
        <select
          aria-label="Switch course"
          value={course.id}
          onChange={(e) => (location.hash = 'course/' + e.target.value)}
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {names[c.id] || c.name}
            </option>
          ))}
        </select>
      </div>
      <h1 className="course-title">{names[course.id] || course.name}</h1>
      {!data ? (
        <p className="notice" role="status">
          Loading gradebook…
        </p>
      ) : data.error ? (
        <div className="notice" role="alert">
          Couldn’t load this gradebook.{' '}
          <button onClick={() => setAttempt(attempt + 1)}>Try again</button>
        </div>
      ) : (
        <Suspense fallback={<p role="status">Opening gradebook…</p>}>
          <Gradebook {...data} scheme={scheme} />
        </Suspense>
      )}
    </>
  )
}
function Workspace({ session, logout }) {
  const { user, courses, client } = session,
    sample = client === demo
  const [prefs, setPrefs] = useState(() => preferences(sample))
  const [completed, setCompleted] = useState(() => (sample ? {} : read('completedAssignments')))
  const [id, setId] = useState(() => Number(location.hash.split('/')[1]))
  const [tab, setTab] = useState('upcoming')
  const [dialog, setDialog] = useState('')
  const [agenda, setAgenda] = useState(null)
  const [retry, setRetry] = useState(0)
  const [warning, setWarning] = useState('')
  const hover = useRef()
  const ordered = [...courses].sort(
    (a, b) => (prefs.order[a.id] ?? Infinity) - (prefs.order[b.id] ?? Infinity),
  )
  const course = courses.find((c) => c.id === id)
  useEffect(() => {
    function change() {
      setId(Number(location.hash.split('/')[1]))
      setDialog('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => {
      clearTimeout(hover.current)
      window.removeEventListener('hashchange', change)
    }
  }, [])
  useEffect(() => {
    let active = true
    setAgenda(null)
    client
      .agenda(courses)
      .then((data) => {
        if (active) setAgenda(data)
      })
      .catch(() => {
        if (active) setAgenda({ error: true })
      })
    return () => {
      active = false
    }
  }, [client, courses, retry])
  function store(key, value) {
    if (sample) return
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
    } catch {
      setWarning('Browser storage is full. Some changes will only last until you refresh.')
    }
  }
  const close = () => setDialog('')
  const customize = () => setDialog('Customize overview')
  return (
    <>
      <header>
        <div className="wrap">
          <a href="#courses">
            <Brand />
          </a>
          <div className="account">
            {sample && <button onClick={logout}>Exit demo</button>}
            <button aria-label="Account menu" onClick={() => setDialog('Account')}>
              <b>
                {user.name
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')}
              </b>
              <ChevronDown size={15} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {warning && <p role="alert">{warning}</p>}
        {course ? (
          <Course
            key={id}
            {...{ course, client }}
            courses={ordered.filter((c) => !prefs.hidden[c.id] || c.id === id)}
            names={prefs.names}
          />
        ) : (
          <Dashboard
            {...{ prefs, customize, agenda, completed, tab, setTab }}
            courses={ordered}
            retry={() => setRetry(retry + 1)}
            toggle={(k) => {
              const next = { ...completed, [k]: !completed[k] }
              setCompleted(next)
              store('completedAssignments', next)
            }}
            preview={(id) => {
              clearTimeout(hover.current)
              if (id === null) return
              hover.current = setTimeout(() => {
                client.course(id).catch(() => {})
                import('./Gradebook')
              }, 250)
            }}
          />
        )}
      </main>
      <footer className="wrap">
        Made by Sahaj Khandelwal
        {!sample && <button onClick={() => setDialog('Feedback')}>Send feedback</button>}
      </footer>
      {dialog && (
        <Modal key={dialog} title={dialog} onClose={close}>
          {dialog === 'Account' ? (
            <div className="account-list">
              <strong>{user.name}</strong>
              <p>{sample ? 'Demo account' : localStorage.getItem('canvasUrl')}</p>
              <button onClick={customize}>
                <SlidersHorizontal size={17} />
                Customize overview
              </button>
              {!sample && (
                <button onClick={() => setDialog('Feedback')}>
                  <MessageSquare size={17} />
                  Send feedback
                </button>
              )}
              <button onClick={logout}>
                <LogOut size={17} />
                {sample ? 'Exit demo' : 'Sign out'}
              </button>
            </div>
          ) : dialog === 'Feedback' ? (
            <Feedback user={user} />
          ) : (
            <Suspense fallback="Loading…">
              <Preferences
                courses={ordered}
                {...prefs}
                onClose={close}
                onSave={(next) => {
                  setPrefs(next)
                  Object.entries(next).forEach(([k, v]) => store(keys[k], v))
                  close()
                }}
              />
            </Suspense>
          )}
        </Modal>
      )}
    </>
  )
}
export default function App() {
  const [session, setSession] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = useRef()
  async function connect(token, domain) {
    if (arguments.length && (!token || !domain)) {
      setError('Enter your Canvas URL and token.')
      return
    }
    current.current?.dispose()
    const client = token ? createCanvasClient(token, domain) : demo
    current.current = client
    setBusy(true)
    setError('')
    try {
      const data = await client.courses()
      if (current.current !== client) return
      if (token) {
        localStorage.setItem('canvasToken', token)
        localStorage.setItem('canvasUrl', domain)
      } else history.replaceState(null, '', '?demo#courses')
      window.scrollTo(0, 0)
      setSession({ ...data, client })
    } catch (e) {
      if (current.current === client) setError(e.message)
    } finally {
      if (current.current === client) setBusy(false)
    }
  }
  useEffect(() => {
    const token = localStorage.getItem('canvasToken'),
      domain = localStorage.getItem('canvasUrl')
    const timer = setTimeout(() => {
      if (new URLSearchParams(location.search).has('demo')) connect()
      else if (token && domain) connect(token, domain)
    }, 0)
    return () => {
      clearTimeout(timer)
      current.current?.dispose()
    }
  }, [])
  function logout() {
    if (current.current !== demo) {
      localStorage.removeItem('canvasUrl')
      localStorage.removeItem('canvasToken')
    }
    current.current?.dispose()
    current.current = null
    setSession(null)
    window.scrollTo(0, 0)
    history.replaceState(null, '', location.pathname)
  }
  return (
    <>
      {session ? (
        <Workspace session={session} logout={logout} />
      ) : (
        <Login {...{ connect, busy, error }} />
      )}
      {import.meta.env.PROD && <Analytics />}
    </>
  )
}
