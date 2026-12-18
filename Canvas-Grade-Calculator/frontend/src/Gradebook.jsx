import React, { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Plus, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react'
import { Modal } from './Modal'
import { calculateGradeLogic, categoryGrade } from './grades'
import './Gradebook.css'

const defaultScale = [
  ['A+', 97],
  ['A', 93],
  ['A-', 90],
  ['B+', 87],
  ['B', 83],
  ['B-', 80],
  ['C+', 77],
  ['C', 73],
  ['C-', 70],
  ['D+', 67],
  ['D', 63],
  ['D-', 60],
  ['F', 0],
]
const round = (n) => Math.round(n * 100) / 100
const pct = (n) => (n == null ? '—' : round(n) + '%')
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const fullDate = (date) =>
  new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const emptyDraft = { edits: {}, dropped: {}, extras: [], custom: [], weights: {} }

function Summary({ current, projected, scheme, reset, changed, openWeights }) {
  const customScale = (scheme || [])
    .map((entry) => [entry.name ?? entry[0], round((entry.value ?? entry[1]) * 100)])
    .filter(([name, value]) => name && Number.isFinite(value))
    .sort((a, b) => b[1] - a[1])
  const scale = customScale.length ? customScale : defaultScale
  const index = (grade) => (grade == null ? -1 : scale.findIndex(([, cutoff]) => round(grade) >= cutoff))
  const next = scale[index(projected) - 1]
  const band = scale[index(projected)]
  const delta = current == null || projected == null ? null : round(projected - current)
  return (
    <aside className="gb-summary">
      <div className="gb-grades" aria-live="polite">
        {[
          ['Current', current],
          ['Projected', projected],
        ].map(([label, grade]) => (
          <div key={label}>
            {label}
            <strong>
              {pct(grade)} <small>{scale[index(grade)]?.[0]}</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="gb-insight">
        {changed && delta !== null && (
          <b>
            {delta > 0 ? '+' : ''}
            {delta} percentage {Math.abs(delta) === 1 ? 'point' : 'points'}
          </b>
        )}
        {band && (
          <span>
            {band[0]} starts at {pct(band[1])}
            {next && (
              <>
                {' '}
                · {round(next[1] - round(projected))} pts to {next[0]}
              </>
            )}
          </span>
        )}
        <span>{customScale.length ? 'Course' : 'Default'} grading scale</span>
      </div>
      <div className="gb-actions">
        <button onClick={openWeights}>
          <SlidersHorizontal size={16} /> Category weights
        </button>
        <button onClick={reset} disabled={!changed}>
          <RotateCcw size={15} /> Reset
        </button>
      </div>
      <p>Try a score or drop an assignment. Your Canvas grades stay unchanged.</p>
    </aside>
  )
}

function Detail({ row, group, editor, onClose }) {
  const { assignment: a, score, submission_comments = [] } = row
  const dates = [
    ['Due', a.due_at],
    ['Submitted', row.submitted_at],
    ['Graded', row.graded_at],
    ['Locks', a.lock_at],
  ]
  const description = useMemo(() => {
    if (!a.description) return ''
    const template = document.createElement('template')
    template.innerHTML = a.description
    template.content.querySelectorAll('style,script').forEach((el) => el.remove())
    template.content.querySelectorAll('p,br,li,div').forEach((el) => el.after('\n'))
    return template.content.textContent.trim()
  }, [a.description])
  return (
    <Modal title={a.name} onClose={onClose}>
      <div className="gb-detail">
        <p>
          {group.name} · {score ?? 'Ungraded'} / {a.points_possible ?? '—'}{' '}
          {score != null && a.points_possible > 0 && '(' + pct((score / a.points_possible) * 100) + ')'}
        </p>
        <div className="gb-controls">What-if score {editor}</div>
        <dl>
          {dates.map(
            ([label, date]) =>
              date && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{fullDate(date)}</dd>
                </div>
              ),
          )}
        </dl>
        {description && (
          <>
            <h3>Description</h3>
            <p>{description}</p>
          </>
        )}
        {submission_comments?.length > 0 && <h3>Comments</h3>}
        {submission_comments?.map((comment) => (
          <div key={comment.id}>
            <b>{comment.author_name}</b>{' '}
            <small>{comment.created_at && fullDate(comment.created_at)}</small>
            <p>{comment.comment}</p>
          </div>
        ))}
        {/^https:\/\//i.test(a.html_url) && (
          <a href={a.html_url} target="_blank" rel="noopener noreferrer">
            Open in Canvas <ArrowUpRight size={16} />
          </a>
        )}
      </div>
    </Modal>
  )
}

export default function Gradebook({ assignments, groups, scheme }) {
  const nextId = useRef(0)
  const [draft, setDraft] = useState(emptyDraft)
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState(null)
  const [showWeights, setShowWeights] = useState(false)
  const { edits, dropped, extras, custom, weights } = draft
  const patch = (values) => setDraft({ ...draft, ...values })
  const changed =
    custom.length > 0 ||
    extras.length > 0 ||
    Object.keys(edits).length > 0 ||
    Object.keys(dropped).length > 0 ||
    Object.keys(weights).length > 0
  const current = useMemo(() => calculateGradeLogic(assignments, groups), [assignments, groups])
  const categories = [...custom, ...groups].map((g) => ({
    ...g,
    group_weight: Math.max(0, Number(weights[g.id] ?? g.group_weight) || 0),
  }))
  const total = round(categories.reduce((sum, g) => sum + g.group_weight, 0))
  const filtered = query.trim().toLowerCase()
  const byGroup = new Map(categories.map((g) => [g.id, { original: [], preview: [], added: [] }]))
  const preview = []
  for (const row of assignments) {
    const a = row.assignment
    if (!a) continue
    const bucket = byGroup.get(a.assignment_group_id)
    bucket?.original.push(row)
    if (dropped[a.id]) continue
    const updated = edits[a.id] == null ? row : { ...row, score: Number(edits[a.id]) }
    preview.push(updated)
    bucket?.preview.push(updated)
  }
  for (const extra of extras) {
    const bucket = byGroup.get(extra.group)
    bucket.added.push(extra)
    if (extra.score === '' || !(Number(extra.points) > 0)) continue
    const row = {
      score: Number(extra.score),
      assignment: { assignment_group_id: extra.group, points_possible: Number(extra.points) },
    }
    bucket.preview.push(row)
    preview.push(row)
  }
  const projected = changed ? calculateGradeLogic(preview, categories) : current

  function setKey(field, id, value) {
    const updated = { ...draft[field] }
    if (value == null || value === false) delete updated[id]
    else updated[id] = value
    patch({ [field]: updated })
  }
  function editor(a, score) {
    const excluded = a.omit_from_final_grade || !(a.points_possible > 0)
    if (excluded) return <small>Excluded</small>
    return (
      <>
        <input
          type="number"
          inputMode="decimal"
          step="any"
          aria-label={'What-if score for ' + a.name}
          placeholder={String(score ?? '—')}
          title="Enter a what-if score. Clear to restore the Canvas score."
          value={edits[a.id] ?? ''}
          disabled={!!dropped[a.id]}
          onChange={(e) => setKey('edits', a.id, e.target.value || null)}
        />
        <button
          aria-pressed={!!dropped[a.id]}
          aria-label={(dropped[a.id] ? 'Restore ' : 'Drop ') + a.name}
          onClick={() => setKey('dropped', a.id, !dropped[a.id])}
        >
          {dropped[a.id] ? 'Restore' : 'Drop'}
        </button>
      </>
    )
  }
  function newExtra(group) {
    return { id: --nextId.current, group, name: '', score: '', points: '' }
  }
  function addCategory() {
    const id = --nextId.current
    patch({
      custom: [
        { id, name: '', group_weight: total > 0 && total < 100 ? round(100 - total) : '', custom: true },
        ...custom,
      ],
      extras: [...extras, newExtra(id)],
    })
    setQuery('')
  }
  function removeCategory(id) {
    const updated = { ...weights }
    delete updated[id]
    patch({
      custom: custom.filter((g) => g.id !== id),
      extras: extras.filter((x) => x.group !== id),
      weights: updated,
    })
  }
  function extraRow(x) {
    const edit = (field) => (event) =>
      patch({
        extras: extras.map((item) => (item === x ? { ...x, [field]: event.target.value } : item)),
      })
    return (
      <div className="gb-extra" key={x.id}>
        <input
          aria-label="Assignment name"
          placeholder="Assignment name (optional)"
          value={x.name}
          onChange={edit('name')}
        />
        <input
          type="number"
          inputMode="decimal"
          step="any"
          aria-label="Hypothetical score"
          placeholder="Score"
          value={x.score}
          onChange={edit('score')}
        />{' '}
        /
        <input
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          aria-label="Points possible"
          placeholder="Total"
          value={x.points}
          onChange={edit('points')}
        />
        <button
          aria-label="Remove assignment"
          onClick={() => patch({ extras: extras.filter((item) => item !== x) })}
        >
          <X size={17} />
        </button>
      </div>
    )
  }

  const sections = categories
    .map((g) => {
      const { original, preview: rows, added } = byGroup.get(g.id)
      const visible = filtered
        ? original.filter((r) => r.assignment.name?.toLowerCase().includes(filtered))
        : original
      if (filtered && !visible.length) return null
      const before = categoryGrade(original, g),
        after = changed ? categoryGrade(rows, g) : before
      return (
        <section key={g.id} className="gb-section">
          <header>
            <h3>
              {g.name || 'New category'} {total > 0 && <small>{pct(g.group_weight)}</small>}
            </h3>
            <b>
              {pct(before)} {before !== after && <>→ {pct(after)}</>}
            </b>
          </header>
          {!!visible.length && (
            <div className="gb-row gb-labels">
              <span>Assignment</span>
              <span>Canvas</span>
              <span>What-if</span>
            </div>
          )}
          {visible.map((row) => {
            const { assignment: a, score } = row
            return (
              <div className={'gb-row' + (dropped[a.id] ? ' is-dropped' : '')} key={a.id}>
                <button className="gb-name" onClick={() => setDetail({ row, group: g })}>
                  {a.name || 'Assignment'}
                  {a.due_at && <small>{shortDate.format(new Date(a.due_at))}</small>}
                </button>
                <span>
                  {score ?? '—'} / {a.points_possible ?? '—'}
                </span>
                <div className="gb-controls">{editor(a, score)}</div>
              </div>
            )
          })}
          {!filtered && added.map(extraRow)}
          {!filtered && (
            <button className="gb-add" onClick={() => patch({ extras: [...extras, newExtra(g.id)] })}>
              <Plus size={16} /> Add assignment
            </button>
          )}
        </section>
      )
    })
    .filter(Boolean)

  return (
    <div className="gb">
      <Summary
        current={current}
        projected={projected}
        scheme={scheme}
        reset={() => setDraft(emptyDraft)}
        changed={changed}
        openWeights={() => setShowWeights(true)}
      />
      <div className="gb-list">
        <label className="gb-search">
          <Search size={18} />
          <input
            type="search"
            aria-label="Search assignments"
            placeholder="Search assignments"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {sections.length ? (
          sections
        ) : (
          <p>
            {filtered
              ? 'No assignments match your search.'
              : 'No assignments yet. Open Category weights to add a category.'}
          </p>
        )}
      </div>
      {detail && (
        <Detail
          {...detail}
          editor={editor(detail.row.assignment, detail.row.score)}
          onClose={() => setDetail(null)}
        />
      )}
      {showWeights && (
        <Modal title="Category weights" onClose={() => setShowWeights(false)}>
          <div className="gb-weights">
            <p>
              {total
                ? 'Only categories with scores count. Their weights are scaled to 100%.'
                : 'All weights are zero. Your grade uses total points.'}
            </p>
            {categories.map((g) => (
              <div className="gb-weight" key={g.id}>
                {g.custom ? (
                  <input
                    aria-label="Category name"
                    placeholder="Category name"
                    value={g.name}
                    onChange={(e) =>
                      patch({
                        custom: custom.map((c) => (c.id === g.id ? { ...c, name: e.target.value } : c)),
                      })
                    }
                  />
                ) : (
                  <span>{g.name}</span>
                )}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  aria-label={'Weight for ' + (g.name || 'new category')}
                  value={weights[g.id] ?? g.group_weight}
                  onChange={(e) => {
                    const value = e.target.value
                    const original = groups.find((item) => item.id === g.id)
                    setKey(
                      'weights',
                      g.id,
                      value !== '' && Number(value) === original?.group_weight ? null : value,
                    )
                  }}
                />{' '}
                %
                {g.custom && (
                  <button aria-label="Remove category" onClick={() => removeCategory(g.id)}>
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
            <div className="gb-actions">
              <button onClick={addCategory}>
                <Plus size={16} /> Add category
              </button>
              <b>Total {pct(total)}</b>
            </div>
            <button className="primary" onClick={() => setShowWeights(false)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
