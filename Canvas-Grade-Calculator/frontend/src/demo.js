import { calculateGradeLogic } from './grades'
const classes = [
  [
    'AP Calculus BC',
    'Integration by parts',
    'Series convergence',
    'Polar equations',
    'Limits and continuity',
    92,
  ],
  [
    'English Literature',
    'Hamlet reading notes',
    'Poetry analysis',
    'Personal essay',
    'The Great Gatsby',
    96,
  ],
  [
    'Chemistry',
    'Acid-base lab report',
    'Reaction kinetics',
    'Chemical equilibrium',
    'Atomic structure',
    85,
  ],
  ['US History', 'The New Deal', 'Primary sources', 'The Progressive Era', 'Civil War', 91],
  ['Studio Art', 'Landscape study', 'Color theory', 'Portrait portfolio', 'Still life', 99],
  ['Spanish IV', 'Lectura y vocabulario', 'El subjuntivo', 'Conversación', 'La cultura', 88],
]
function date(offset, hour = 23) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  d.setHours(hour, hour === 23 ? 59 : 0, 0, 0)
  return d.toISOString()
}
const groups = [
  { id: 1, name: 'Coursework', group_weight: 40 },
  { id: 2, name: 'Assessments', group_weight: 60 },
]
function course(id) {
  const [, first, second, third, fourth, n] = classes[id - 1]
  const rows = [
    [first, null, 20, [0, 0, 1, 2, 3, 5][id - 1]],
    [second, Math.round(n / 5), 20, -3],
    ['Weekly reflection', null, 10, -4],
    ['Participation', 10, 10, -6],
    [third, n - 3, 100, -8],
    [fourth, n + 1, 100, -12],
  ]
  return {
    groups,
    assignments: rows.map(([name, score, points_possible, offset], i) => ({
      score,
      assignment: {
        id: id * 10 + i,
        name,
        points_possible,
        assignment_group_id: i < 4 ? 1 : 2,
        due_at: date(offset, 23),
      },
    })),
  }
}
const courses = classes.map(([name], i) => {
  const id = i + 1
  const { assignments } = course(id)
  const score = calculateGradeLogic(assignments, groups)
  return {
    id,
    name,
    current_score: score,
    current_grade:
      score >= 97 ? 'A+' : score >= 93 ? 'A' : score >= 90 ? 'A-' : score >= 87 ? 'B+' : 'B',
  }
})
function task(c, i) {
  const a = course(c.id).assignments[i].assignment
  return {
    course_id: c.id,
    course_name: c.name,
    assignment_name: a.name,
    due_at: a.due_at,
    html_url: '#course/' + c.id,
    key: a.id,
  }
}
export const demo = {
  courses: async () => ({ user: { name: 'Alex Morgan' }, courses }),
  agenda: async () => ({
    upcoming: courses.map((c) => task(c, 0)),
    overdue: courses.slice(2, 4).map((c) => task(c, 2)),
  }),
  course: async (id) => course(id),
  scheme: async () => null,
  dispose() {},
}
