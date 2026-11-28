import { after, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadJobs } from "../lib/jobs.js";
import { addSavedId, loadSavedIds, removeSavedId, resolveSavedJobs } from "../lib/saved.js";
import { createApp } from "../server.js";

async function startServer(savedPath) {
  const server = createApp({ savedPath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

describe("saved jobs store", () => {
  let dir;
  let savedPath;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "job-board-saved-"));
    savedPath = join(dir, "saved.json");
  });

  after(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  test("returns an empty list when saved.json does not exist yet", async () => {
    assert.deepEqual(await loadSavedIds(savedPath), []);
  });

  test("keeps only one copy if the same id is added twice", async () => {
    assert.deepEqual(await addSavedId("j1", savedPath), { ids: ["j1"], added: true });
    assert.deepEqual(await addSavedId("j1", savedPath), { ids: ["j1"], added: false });
    assert.deepEqual(await addSavedId("j3", savedPath), { ids: ["j1", "j3"], added: true });
    assert.deepEqual(await loadSavedIds(savedPath), ["j1", "j3"]);
  });

  test("removes a saved id and handles missing ones cleanly", async () => {
    await addSavedId("j1", savedPath);
    await addSavedId("j2", savedPath);

    assert.deepEqual(await removeSavedId("j1", savedPath), { ids: ["j2"], removed: true });
    assert.deepEqual(await removeSavedId("j1", savedPath), { ids: ["j2"], removed: false });
    assert.deepEqual(await loadSavedIds(savedPath), ["j2"]);
  });

  test("resolves saved ids into job objects and drops unknown ids", async () => {
    const jobs = await loadJobs();
    const resolved = resolveSavedJobs(jobs, ["j3", "missing", "j1"]);
    assert.deepEqual(
      resolved.map((j) => j.id),
      ["j3", "j1"],
    );
  });
});

describe("saved jobs API", () => {
  let tempDir;
  let count = 0;

  beforeEach(async () => {
    if (!tempDir) tempDir = await mkdtemp(join(tmpdir(), "job-board-api-"));
    count += 1;
  });

  after(async () => {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  });

  const nextPath = () => join(tempDir, `saved-${count}.json`);

  test("lists saved jobs after saving one", async () => {
    const { baseUrl, close } = await startServer(nextPath());
    try {
      const emptyRes = await fetch(`${baseUrl}/api/saved`);
      assert.equal(emptyRes.status, 200);
      assert.deepEqual(await emptyRes.json(), []);

      const saveRes = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j2" }),
      });
      assert.equal(saveRes.status, 201);
      const savedBody = await saveRes.json();
      assert.equal(savedBody.job.id, "j2");
      assert.equal(savedBody.alreadySaved, false);

      const listRes = await fetch(`${baseUrl}/api/saved`);
      assert.equal(listRes.status, 200);
      assert.deepEqual(
        (await listRes.json()).map((j) => j.id),
        ["j2"],
      );
    } finally {
      await close();
    }
  });

  test("saving the same job twice keeps one copy", async () => {
    const { baseUrl, close } = await startServer(nextPath());
    try {
      const first = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(first.status, 201);

      const second = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(second.status, 200);
      assert.equal((await second.json()).alreadySaved, true);

      const saved = await (await fetch(`${baseUrl}/api/saved`)).json();
      assert.deepEqual(
        saved.map((j) => j.id),
        ["j1"],
      );
    } finally {
      await close();
    }
  });

  test("keeps saved jobs after restarting the server", async () => {
    const savedPath = nextPath();
    const first = await startServer(savedPath);
    try {
      const res = await fetch(`${first.baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j5" }),
      });
      assert.equal(res.status, 201);
    } finally {
      await first.close();
    }

    const second = await startServer(savedPath);
    try {
      const res = await fetch(`${second.baseUrl}/api/saved`);
      assert.equal(res.status, 200);
      assert.deepEqual(
        (await res.json()).map((j) => j.id),
        ["j5"],
      );
    } finally {
      await second.close();
    }
  });

  test("deletes a saved job", async () => {
    const { baseUrl, close } = await startServer(nextPath());
    try {
      await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j4" }),
      });

      const delRes = await fetch(`${baseUrl}/api/saved/j4`, { method: "DELETE" });
      assert.equal(delRes.status, 200);
      assert.deepEqual(await delRes.json(), { removed: "j4" });

      const listRes = await fetch(`${baseUrl}/api/saved`);
      assert.deepEqual(await listRes.json(), []);
    } finally {
      await close();
    }
  });

  test("returns clear errors for unknown job ids and bad payloads", async () => {
    const { baseUrl, close } = await startServer(nextPath());
    try {
      const unknownPost = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "nope" }),
      });
      assert.equal(unknownPost.status, 404);
      assert.match((await unknownPost.json()).error, /unknown job id/i);

      const missingId = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(missingId.status, 400);
      assert.match((await missingId.json()).error, /jobId is required/i);

      const badJson = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      });
      assert.equal(badJson.status, 400);
      assert.match((await badJson.json()).error, /invalid json/i);

      const unknownDelete = await fetch(`${baseUrl}/api/saved/nope`, { method: "DELETE" });
      assert.equal(unknownDelete.status, 404);
      assert.match((await unknownDelete.json()).error, /unknown job id/i);

      const unsavedDelete = await fetch(`${baseUrl}/api/saved/j1`, { method: "DELETE" });
      assert.equal(unsavedDelete.status, 404);
      assert.match((await unsavedDelete.json()).error, /not saved/i);

      assert.equal((await fetch(`${baseUrl}/api/jobs`)).status, 200);
    } finally {
      await close();
    }
  });

  test("handles concurrent saves without losing any", async () => {
    const { baseUrl, close } = await startServer(nextPath());
    try {
      const responses = await Promise.all(
        ["j1", "j2", "j3", "j4"].map((jobId) =>
          fetch(`${baseUrl}/api/saved`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jobId }),
          }),
        ),
      );
      assert.ok(responses.every((r) => r.status === 201));

      const saved = await (await fetch(`${baseUrl}/api/saved`)).json();
      assert.deepEqual(saved.map((j) => j.id).sort(), ["j1", "j2", "j3", "j4"]);
    } finally {
      await close();
    }
  });

  test("page includes the saved jobs list", async () => {
    const { baseUrl, close } = await startServer(nextPath());
    try {
      const res = await fetch(`${baseUrl}/`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /id="saved-jobs"/);
      assert.match(html, /Saved jobs/);
    } finally {
      await close();
    }
  });
});
