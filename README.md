# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `/api/saved` handles saved jobs, and `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: reading, updating and resolving saved job IDs in `saved.json`.
- `jobs.json`: the jobs.
- `saved.json`: created on the first save to store saved job IDs across reloads.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## What I built

I added saved jobs end to end on top of the starter:

- Each job in the list now has a Save button (which turns into Saved once added).
- Below the search list on the same page, a Saved jobs section shows everything saved so far, with a Remove button on each item.
- Behind the UI, `server.js` exposes `GET /api/saved`, `POST /api/saved` (`{ "jobId": "..." }`), and `DELETE /api/saved/:jobId`. Saving the same job twice keeps one copy, and unknown or invalid job IDs return a 400 or 404 JSON error instead of crashing.
- `lib/saved.js` saves the list in `saved.json` on the server so saved jobs stay after a reload or server restart.
- `test/saved.test.js` covers the store functions and the HTTP routes using `node:test`.

Run the app with `npm start` and the test suite with `npm test`.

### One decision and why

I stored only an array of `jobId` strings in `saved.json` and resolved them against `jobs.json` when `GET /api/saved` is called, rather than copying whole job objects into `saved.json`. That keeps `jobs.json` as the single place for job details (if a stipend or title changes, saved jobs stay up to date) and makes duplicate checks simple. I also queued writes per file path in `lib/saved.js` so two fast clicks don't overwrite each other.

### What I would do next

- Write `saved.json` through a temporary file and rename it so a crash mid-write can't corrupt the file.
- Add a small browser test (e.g. Playwright) to click Save/Remove and reload the page for real, not just test the API.
- Scope saved jobs per user or session if accounts are added later.
