// Keep in sync with calculate_grade_logic in backend/app.py. Callers apply
// manual exclusions and score edits before passing in a projected scenario.
function counts({ assignment, score }) {
  return !assignment?.omit_from_final_grade && assignment?.points_possible > 0 && Number.isFinite(score)
}

function pointsGrade(rows) {
  let earned = 0
  let possible = 0
  for (const { score, assignment } of rows) {
    earned += score
    possible += assignment.points_possible
  }
  return possible ? (earned / possible) * 100 : null
}

export function categoryGrade(submissions, group) {
  const rows = submissions.filter(counts)
  const rules = group?.rules
  if (!rules?.drop_lowest && !rules?.drop_highest) return pointsGrade(rows)

  const protectedIds = new Set(rules.never_drop)
  const kept = []
  const eligible = []
  for (const row of rows) {
    if (protectedIds.has(row.assignment.id)) kept.push(row)
    else eligible.push(row)
  }
  if (!eligible.length) return pointsGrade(kept)

  const percent = (row) => (row.score / row.assignment.points_possible) * 100
  eligible.sort((a, b) => percent(a) - percent(b))
  // Keep at least one eligible score, giving low drops precedence.
  const low = Math.min(rules.drop_lowest || 0, eligible.length - 1)
  const high = rules.drop_highest || 0
  const end = low + high >= eligible.length ? eligible.length : eligible.length - high
  return pointsGrade(kept.concat(eligible.slice(low, end)))
}

export function calculateGradeLogic(assignments, groups) {
  const byId = new Map(groups.map((group) => [group.id, group]))
  const buckets = new Map()
  for (const row of assignments) {
    const id = row.assignment?.assignment_group_id
    if (!buckets.has(id)) buckets.set(id, [])
    buckets.get(id).push(row)
  }

  let totalWeight = 0
  let grade = 0
  for (const [id, submissions] of buckets) {
    const group = byId.get(id)
    const weight = group?.group_weight || 0
    if (!weight) continue
    const average = categoryGrade(submissions, group)
    if (average === null) continue
    totalWeight += weight
    grade += (average * weight) / 100
  }

  // The backend's points-only fallback uses every graded row before automatic drops.
  if (!totalWeight) return pointsGrade(assignments.filter(counts))
  return totalWeight === 100 ? grade : (grade / totalWeight) * 100
}
