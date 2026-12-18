import { photos } from './photos'
import { useState, useEffect } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ArrowRight,
  ChevronDown,
  ArrowUpRight,
  LockKeyhole,
  Globe2,
  KeyRound,
} from 'lucide-react'
export function Brand() {
  return (
    <span className="brand">
      <img width="38" height="38" alt="" src="/favicon.svg" />
      Canvas Plus
    </span>
  )
}
export default function Login({ connect, busy, error }) {
  const [scene, setScene] = useState(0)
  const [score, setScore] = useState(95)
  const projected = (88 * 0.8 + score * 0.2).toFixed(1)
  const shift = (step) => setScene((i) => (i + step + photos.length) % photos.length)
  const [visible, setVisible] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (busy) {
      const t = setTimeout(() => setSlow(true), 5000)
      return () => clearTimeout(t)
    }
  }, [busy])
  return (
    <main className="login" style={{ backgroundImage: 'url(' + photos[scene].src + ')' }}>
      <div className="login-top">
        <Brand />
        <a href="https://about.usecanvascalc.com" target="_blank" rel="noreferrer">
          About Canvas Plus <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="login-content">
        <section className="example">
          <h1>
            What if you got
            <br />
            <em>{score}%</em> on the final?
          </h1>
          <div className="scenario">
            <label htmlFor="exam">
              Try a score <span>Final exam · 20% weight</span>
            </label>
            <input
              id="exam"
              type="range"
              min="0"
              max="100"
              value={score}
              aria-valuetext={score + ' percent'}
              style={{ '--score': score + '%' }}
              onChange={(e) => setScore(+e.target.value)}
            />
            <output htmlFor="exam">
              Sample grade <strong>88%</strong>
              <ArrowRight size={18} />
              <strong>{projected}%</strong>
            </output>
          </div>
        </section>
        <div className="left">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              connect(
                data.get('token').trim(),
                data
                  .get('domain')
                  .trim()
                  .replace(/^https?:\/\//i, '')
                  .replace(/\/+$/, ''),
              )
            }}
          >
            <h2>Welcome to Canvas Plus</h2>
            <p>Connect your school account to see your grades.</p>
            <label htmlFor="domain">School Canvas URL</label>
            <div className="field">
              <Globe2 />
              <input
                required
                id="domain"
                name="domain"
                autoCapitalize="none"
                spellCheck="false"
                placeholder="school.instructure.com"
                defaultValue={localStorage.getItem('canvasUrl') || 'cuhsd.instructure.com'}
              />
            </div>
            <label htmlFor="token">Access token</label>
            <div className="field">
              <KeyRound />
              <input
                required
                id="token"
                name="token"
                autoComplete="off"
                placeholder="Paste your Canvas token"
                type={visible ? 'text' : 'password'}
                defaultValue={localStorage.getItem('canvasToken') || ''}
              />
              <button
                type="button"
                aria-label={visible ? 'Hide token' : 'Show token'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <details>
              <summary>
                Where do I find my token? <ChevronDown size={15} />
              </summary>
              <p>
                In Canvas, open Account → Settings. Under Approved Integrations, choose + New Access
                Token. Generate a token and paste it here.
              </p>
            </details>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? 'Connecting…' : 'Connect to Canvas'}
              <ArrowRight size={18} />
            </button>
            {slow && <p role="status">The server is waking up. This can take about 30 seconds.</p>}
            <button className="demo-link" type="button" onClick={() => connect()}>
              Explore the demo <ArrowUpRight size={16} />
            </button>
          </form>
          <div className="login-bottom">
            <details>
              <summary>
                <LockKeyhole size={14} />
                Token privacy
              </summary>
              <p>
                We save your token in this browser and send it through the Canvas Plus server to fetch
                your Canvas data. Sign out to remove it from this browser.
              </p>
            </details>
          </div>
        </div>
      </div>
      <div className="scenes">
        <button onClick={() => shift(-1)} aria-label="Previous photo">
          <ChevronLeft size={19} />
        </button>
        <button onClick={() => shift(1)} aria-label="Next photo">
          <ChevronRight size={19} />
        </button>
        <span aria-live="polite">{photos[scene].name}</span>
      </div>
    </main>
  )
}
