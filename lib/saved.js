// Reading and updating saved job IDs in a JSON file.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findJob } from "./jobs.js";

const DEFAULT_SAVED_PATH = new URL("../saved.json", import.meta.url);
const queues = new Map();

function toFilePath(path) {
  return path instanceof URL ? fileURLToPath(path) : String(path);
}

// Keep writes in order per file so rapid clicks don't overwrite each other.
function runInQueue(path, fn) {
  const key = toFilePath(path);
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(key, next.catch(() => {}));
  return next;
}

export async function loadSavedIds(path = DEFAULT_SAVED_PATH) {
  try {
    const raw = await readFile(path, "utf8");
    if (!raw.trim()) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data.filter((id) => typeof id === "string") : [];
  } catch (err) {
    if (err?.code === "ENOENT") return [];
    throw err;
  }
}

async function writeSavedIds(ids, path = DEFAULT_SAVED_PATH) {
  const filePath = toFilePath(path);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(ids, null, 2)}\n`, "utf8");
}

export async function addSavedId(jobId, path = DEFAULT_SAVED_PATH) {
  return runInQueue(path, async () => {
    const ids = await loadSavedIds(path);
    if (ids.includes(jobId)) return { ids, added: false };
    const nextIds = [...ids, jobId];
    await writeSavedIds(nextIds, path);
    return { ids: nextIds, added: true };
  });
}

export async function removeSavedId(jobId, path = DEFAULT_SAVED_PATH) {
  return runInQueue(path, async () => {
    const ids = await loadSavedIds(path);
    if (!ids.includes(jobId)) return { ids, removed: false };
    const nextIds = ids.filter((id) => id !== jobId);
    await writeSavedIds(nextIds, path);
    return { ids: nextIds, removed: true };
  });
}

/* Turn saved job IDs into full job objects, skipping any that no longer exist. */
export function resolveSavedJobs(jobs, savedIds) {
  return savedIds.map((id) => findJob(jobs, id)).filter(Boolean);
}
