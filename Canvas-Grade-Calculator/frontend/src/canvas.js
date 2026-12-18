// One client per login. Share in-flight requests, then briefly reuse successful
// results when the student returns to a course. Nothing persists across reloads.
const CACHE_MS = 60_000

export function createCanvasClient(token, canvasUrl) {
  const cache = new Map()
  const controller = new AbortController()
  const { signal } = controller

  function load(key, fetchData) {
    if (signal.aborted) return Promise.reject(signal.reason)
    const cached = cache.get(key)
    if (cached && cached.expires > Date.now()) return cached.promise

    const entry = { expires: Infinity }
    entry.promise = fetchData().then(
      (data) => {
        entry.expires = data?.partial ? 0 : Date.now() + CACHE_MS
        return data
      },
      (error) => {
        cache.delete(key)
        throw error
      },
    )
    cache.set(key, entry)
    return entry.promise
  }

  async function post(path, params = {}) {
    const response = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, canvasUrl, ...params }),
      signal,
    })
    if (response.status === 401 || response.status === 403) {
      throw new Error('Canvas denied access. Check your school address and access token.')
    }
    // During a phased rollout the frontend may reach the previous Render service.
    if (response.status === 404 && path === 'agenda') {
      const [upcoming, overdue] = await Promise.all([
        post('upcoming-assignments'),
        post('overdue-assignments'),
      ])
      return { upcoming, overdue }
    }
    if (!response.ok) {
      throw new Error('Could not load Canvas data. Please try again.')
    }
    return response.json()
  }

  function checkLists(...lists) {
    if (!lists.every(Array.isArray)) {
      throw new Error('Canvas returned incomplete data. Please try again.')
    }
  }

  return {
    courses: () =>
      load('courses', async () => {
        const { user, courses } = await post('courses')
        checkLists(courses)
        return { user, courses }
      }),

    agenda(courses) {
      const key = courses
        .map((course) => course.id)
        .sort()
        .join(',')
      return load(`agenda:${key}`, async () => {
        const { upcoming, overdue, partial } = await post('agenda', { courses })
        checkLists(upcoming, overdue)
        return { upcoming, overdue, partial }
      })
    },

    course: (id) =>
      load(`course:${id}`, async () => {
        const [assignments, groups] = await Promise.all([
          post(`course/${id}/assignments`),
          post(`course/${id}/groups`),
        ])
        checkLists(assignments, groups)
        return { assignments, groups }
      }),

    scheme: (id) =>
      load(`scheme:${id}`, async () => {
        const { grading_scheme } = await post(`course/${id}/grading-scheme`)
        return Array.isArray(grading_scheme) && grading_scheme.length ? grading_scheme : null
      }),

    dispose() {
      controller.abort()
      cache.clear()
    },
  }
}
