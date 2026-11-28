// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import { addSavedId, loadSavedIds, removeSavedId, resolveSavedJobs } from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);
const DEFAULT_JOBS_PATH = new URL("./jobs.json", import.meta.url);
const DEFAULT_SAVED_PATH = new URL("./saved.json", import.meta.url);

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function badRequest(status, message) {
  return Object.assign(new Error(message), { status });
}

async function readJsonBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 64 * 1024) throw badRequest(413, "Request body too large");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) throw badRequest(400, "Request body is required");
  try {
    return JSON.parse(raw);
  } catch {
    throw badRequest(400, "Invalid JSON body");
  }
}

function getSavedIdFromPath(pathname) {
  if (!pathname.startsWith("/api/saved/")) return null;
  const raw = pathname.slice("/api/saved/".length);
  if (!raw || raw.includes("/")) return null;
  try {
    const id = decodeURIComponent(raw).trim();
    if (!id) throw badRequest(400, "jobId is required");
    return id;
  } catch (err) {
    if (err.status) throw err;
    throw badRequest(400, "Invalid job id");
  }
}

export function createApp({ jobsPath = DEFAULT_JOBS_PATH, savedPath = DEFAULT_SAVED_PATH } = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs(jobsPath);
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, savedIds] = await Promise.all([loadJobs(jobsPath), loadSavedIds(savedPath)]);
        return sendJson(res, 200, resolveSavedJobs(jobs, savedIds));
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        const body = await readJsonBody(req);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return sendJson(res, 400, { error: "JSON object with jobId is required" });
        }
        const jobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
        if (!jobId) {
          return sendJson(res, 400, { error: "jobId is required" });
        }

        const jobs = await loadJobs(jobsPath);
        const job = findJob(jobs, jobId);
        if (!job) {
          return sendJson(res, 404, { error: `Unknown job id: ${jobId}` });
        }

        const { added } = await addSavedId(jobId, savedPath);
        return sendJson(res, added ? 201 : 200, { job, alreadySaved: !added });
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        const jobId = getSavedIdFromPath(url.pathname);
        if (!jobId) {
          return sendJson(res, 404, { error: "Not found" });
        }

        const jobs = await loadJobs(jobsPath);
        if (!findJob(jobs, jobId)) {
          return sendJson(res, 404, { error: `Unknown job id: ${jobId}` });
        }

        const { removed } = await removeSavedId(jobId, savedPath);
        if (!removed) {
          return sendJson(res, 404, { error: `Job is not saved: ${jobId}` });
        }
        return sendJson(res, 200, { removed: jobId });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err.status) {
        return sendJson(res, err.status, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
