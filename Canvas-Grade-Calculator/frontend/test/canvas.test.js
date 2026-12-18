import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasClient } from '../src/canvas.js'

test('course loads share requests until expiry and disposal ends the session', async (t) => {
  let time = 0
  t.mock.method(Date, 'now', () => time)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]))
  const client = createCanvasClient('fixture', 'school.example')
  await Promise.all([client.course(1), client.course(1)])
  time = 59999
  await client.course(1)
  assert.equal(fetch.mock.callCount(), 2)
  time = 60001
  await client.course(1)
  assert.equal(fetch.mock.callCount(), 4)
  client.dispose()
  await assert.rejects(client.course(1))
  assert.ok(fetch.mock.calls[0].arguments[1].signal.aborted)
})

test('retry replaces partial data and failures are not cached', async (t) => {
  const client = createCanvasClient('fixture', 'school.example')
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    if (calls === 1) return new Response(null, { status: 502 })
    return Response.json({ upcoming: [], overdue: [], partial: calls === 2 })
  })
  await assert.rejects(client.agenda([]))
  assert.ok((await client.agenda([])).partial)
  assert.equal((await client.agenda([])).partial, false)
  assert.equal(calls, 3)
})
