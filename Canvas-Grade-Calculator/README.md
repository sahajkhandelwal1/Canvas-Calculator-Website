# Canvas Plus V2

Canvas Plus connects to a Canvas school account and shows course grades and an agenda. The gradebook lets students test new scores, drop work, change category weights and create hypothetical assignments. Edits stay in the browser and reset on course changes. They never change Canvas.

## Run locally

From the application directory, run the services in separate terminals.

```sh
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python3 -m flask --app app run --port 5001
```

```sh
cd frontend
npm ci
npm run dev
```

Open [the login page](http://127.0.0.1:5173/) or [the demo](http://127.0.0.1:5173/?demo). The demo uses sample data, skips automatic login, and keeps preferences in memory. Real logins save the token and school address in browser storage. Canvas requests go through Flask. Sign out from the account menu to remove the saved login.

## Where to make changes

- `frontend/src/App.jsx` handles login state, course navigation, and preferences. Login, Dashboard, Gradebook and Preferences have their own components.
- `frontend/src/canvas.js` shares in-flight requests and caches successful responses for 60 seconds per login. Signing out or reloading clears the cache. Hovering over a course briefly starts loading it.
- `frontend/src/grades.js` calculates grades locally. Keep it in sync with `calculate_grade_logic` in `backend/app.py`. The existing points-only fallback uses all eligible graded rows before automatic drops.
- `backend/app.py` handles Canvas access. The dashboard sends the active course list to `POST /api/agenda`. One paginated submissions stream per course provides both upcoming and overdue work. The older routes remain available.

## Verify and deploy

Run `python3 -m unittest` from backend. Run `npm test` and `npm run build` from frontend with Node 22 and Python 3 available. Tests use fixtures and require no Canvas login.

Vercel serves frontend/dist and forwards /api through frontend/vercel.json. Deploy the backend from backend/ on Render with `gunicorn --threads 4 app:app` to allow course requests during agenda loading. Check any manually configured start command separately. Sleeping Render instances can still delay the first request.
