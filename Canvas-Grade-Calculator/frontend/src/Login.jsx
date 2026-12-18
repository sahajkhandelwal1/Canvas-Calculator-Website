import { useState, useEffect } from 'react'
import {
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
    <main className="login">
      <div className="left">
        <Brand />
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
          <h1>Connect to Canvas</h1>
          <p>Check your grades and try out what-if scores.</p>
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
              In Canvas, open Account → Settings. Under Approved Integrations, choose + New Access Token.
              Generate a token and paste it here.
            </p>
          </details>
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Connecting…' : 'Connect to Canvas'}
            <ArrowRight size={18} />
          </button>
          {slow && <p role="status">The server is waking up. This can take about 30 seconds.</p>}
          <button className="demo-link" type="button" onClick={() => connect()}>
            Explore a demo <ArrowUpRight size={16} />
          </button>
        </form>
        <div className="login-bottom">
          <a href="https://about.usecanvascalc.com" target="_blank" rel="noreferrer">
            About Canvas Plus <ArrowUpRight size={14} />
          </a>
          <details>
            <summary>
              <LockKeyhole size={14} />
              Token privacy
            </summary>
            <p>
              We save your token in this browser and send it through the Canvas Plus server to fetch your
              Canvas data. Sign out to remove it from this browser.
            </p>
          </details>
        </div>
      </div>
      <div className="art" aria-hidden="true" />
    </main>
  )
}
