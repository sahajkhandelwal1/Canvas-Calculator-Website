import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { calculateGradeLogic, categoryGrade } from '../src/grades.js'

const row = (id, score, points = 100, group = 1, omit = false) => ({
  score,
  assignment: { id, points_possible: points, assignment_group_id: group, omit_from_final_grade: omit },
})
const group = (weight, rules = {}, id = 1) => ({ id, group_weight: weight, rules })

test('category drops by percentage, protects scores and leaves inputs untouched', () => {
  const rows = [row(1, 1, 10), row(2, 80), row(3, 10, 10), row(4, 60), row(5, 100, 100, 1, true)]
  const snapshot = structuredClone(rows)
  const rules = { drop_lowest: 1, drop_highest: 1, never_drop: [1] }
  assert.equal(categoryGrade(rows, group(40, rules)), (81 / 110) * 100)
  assert.deepEqual(rows, snapshot)
})

test('category distinguishes ungraded, zero and a single protected score', () => {
  const category = group(30, { drop_lowest: 1, never_drop: [1] })
  assert.equal(categoryGrade([row(1, null), row(2, 10, 0)], category), null)
  assert.equal(categoryGrade([row(1, 0)], category), 0)
  assert.equal(categoryGrade([row(2, 75)], category), 75)
})

test('browser matches the Python calculator across weighted and points-only scenarios', () => {
  const cases = [
    [[], []],
    [
      [row(1, 90), row(2, 70, 100, -1)],
      [group(80), group(20, {}, -1)],
    ],
    [[row(1, 50), row(2, 100)], [group(0, { drop_lowest: 1 })]],
    [[row(1, null), row(2, 5, 0), row(3, 12, 10, 1, true)], [group(100)]],
    [[row(1, 7.5, 10), row(2, 80, 100, 2)], []],
  ]
  for (const weight of [0, 30, 50, 100]) {
    for (const drop_lowest of [0, 1, 4]) {
      for (const drop_highest of [0, 1, 3]) {
        for (const secondScore of [null, 0, 95]) {
          cases.push([
            [row(1, 0), row(2, 13, 15), row(3, 76), row(4, 110), row(5, secondScore, 100, 2)],
            [group(weight, { drop_lowest, drop_highest, never_drop: [1] }), group(50, {}, 2)],
          ])
        }
      }
    }
  }

  const expected = JSON.parse(
    execFileSync(
      'python3',
      [
        '-B',
        '-c',
        `
import json, sys
from app import calculate_grade_logic
print(json.dumps([calculate_grade_logic(*case) for case in json.load(sys.stdin)]))
`,
      ],
      { cwd: new URL('../../backend/', import.meta.url), input: JSON.stringify(cases) },
    ),
  )
  cases.forEach(([rows, groups], index) => {
    const result = calculateGradeLogic(rows, groups)
    const target = expected[index]
    if (target === null) assert.equal(result, null)
    else assert.ok(Number.isFinite(result) && Math.abs(result - target) < 1e-10, 'case ' + index)
  })
})
