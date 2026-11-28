const list = document.getElementById("jobs");
const savedList = document.getElementById("saved-jobs");
const savedCount = document.getElementById("saved-count");
const savedEmpty = document.getElementById("saved-empty");
const errorEl = document.getElementById("error");
const search = document.getElementById("search");

let jobs = [];
let saved = [];
let latestQuery = "";

function jobText(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function makeRow(job, label, onClick, disabled = false) {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = jobText(job);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  btn.disabled = disabled;
  btn.addEventListener("click", onClick);

  li.append(text, btn);
  return li;
}

function drawJobs() {
  const savedIds = new Set(saved.map((j) => j.id));
  list.innerHTML = "";
  for (const job of jobs) {
    const isSaved = savedIds.has(job.id);
    list.append(makeRow(job, isSaved ? "Saved" : "Save", () => saveJob(job.id), isSaved));
  }
}

function drawSaved() {
  savedCount.textContent = String(saved.length);
  savedEmpty.hidden = saved.length > 0;
  savedList.innerHTML = "";
  for (const job of saved) {
    savedList.append(makeRow(job, "Remove", () => removeJob(job.id)));
  }
}

async function requestJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data;
}

async function show(query = "") {
  latestQuery = query;
  try {
    const data = await requestJson(`/api/jobs?q=${encodeURIComponent(query)}`);
    if (query !== latestQuery) return;
    jobs = data;
    errorEl.textContent = "";
    drawJobs();
  } catch (err) {
    errorEl.textContent = err.message;
  }
}

async function loadSaved() {
  try {
    saved = await requestJson("/api/saved");
    drawSaved();
    drawJobs();
  } catch (err) {
    errorEl.textContent = err.message;
  }
}

async function saveJob(jobId) {
  try {
    await requestJson("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    });
    errorEl.textContent = "";
    await loadSaved();
  } catch (err) {
    errorEl.textContent = err.message;
  }
}

async function removeJob(jobId) {
  try {
    await requestJson(`/api/saved/${encodeURIComponent(jobId)}`, { method: "DELETE" });
    errorEl.textContent = "";
    await loadSaved();
  } catch (err) {
    errorEl.textContent = err.message;
  }
}

search.addEventListener("input", () => show(search.value));
Promise.all([show(), loadSaved()]);
