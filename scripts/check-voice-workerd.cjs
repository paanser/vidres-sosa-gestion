const { buildSync } = require("esbuild"),
  { Miniflare, convertV4MiniflareOptions } = require("miniflare"),
  assert = require("node:assert/strict"),
  fs = require("fs");
(async () => {
  const m = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      compatibilityDate: "2026-11-04",
      compatibilityFlags: ["nodejs_compat"],
      script: buildSync({
        stdin: {
          resolveDir: process.cwd(),
          contents: `import {voice,agent} from "./worker/local-ai.js";import {digest} from "./worker/security.js";
export default {async fetch(r,{DB}){let path=new URL(r.url).pathname;
return Response.json(path.startsWith("/agent/")?await agent(r,DB,path,{LOCAL_AI_AGENT_SHA256:await digest("a".repeat(64))}):await voice(r,DB,{hash:"test",user:{id:"test"}},path))}}`,
        },
        bundle: true,
        format: "esm",
        platform: "node",
        write: false,
      }).outputFiles[0].text,
      d1Databases: ["DB"],
      outboundService: () => {
        throw Error("unexpected network");
      },
    }),
  );
  try {
    const db = await m.getD1Database("DB");
    await db.exec(
      "CREATE TABLE users(id TEXT PRIMARY KEY,active INTEGER,name TEXT); INSERT INTO users VALUES('test',1,'Pau'); CREATE TABLE records(collection TEXT,data TEXT,ordinal INTEGER); CREATE TABLE mutation_guards(id TEXT,token_hash TEXT,revision INTEGER,admin_only INTEGER,allow_change INTEGER,import_id TEXT);",
    );
    for (let name of [
      "0002_d1_files",
      "0010_local_ai_jobs",
      "0011_voice_model",
    ])
      await db.exec(
        fs
          .readFileSync("worker/migrations/" + name + ".sql", "utf8")
          .replace(/--[^\n]*/g, "")
          .replace(/\s+/g, " "),
      );
    const api = async (path, data) =>
      (
        await m.dispatchFetch("https://example.test" + path, {
          method: data ? "POST" : "GET",
          headers: {
            authorization: "Bearer " + "a".repeat(64),
            "Content-Type": Buffer.isBuffer(data)
              ? "audio/wav"
              : "application/json",
          },
          body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
        })
      ).json();
    let audio = Buffer.alloc(2500000);
    audio.write("RIFF....WAVEfmt ");
    for (let [path, data] of [
      ["/ai/transcribe", audio],
      ["/ai/speak", { text: "Hola" }],
    ])
      assert.equal((await api(path, data)).offline, true);
    const claim = () => api("/agent/ai-jobs/claim", {});
    await claim();
    assert.deepEqual(await api("/ai/voz"), {
      online: true,
      model: "",
      fallback: false,
    });
    await api("/agent/ai-jobs/claim", { model: "small", fallback: false });
    assert.deepEqual(await api("/ai/voz"), {
      online: true,
      model: "small",
      fallback: false,
    });
    await api("/agent/ai-jobs/claim", { model: "base", fallback: true });
    assert.deepEqual(await api("/ai/voz"), {
      online: true,
      model: "base",
      fallback: true,
    });
    for (let [path, data, result] of [
      [
        "/ai/transcribe",
        audio,
        { transcript: "Pau", model: "base", fallback: true },
      ],
      [
        "/ai/speak",
        { text: "Hola" },
        {
          mime: "audio/mpeg",
          audio: Buffer.from("ID3" + "x".repeat(40000)).toString("base64"),
        },
      ],
    ]) {
      const { jobId } = await api(path, data);
      const { job } = await claim();
      assert.equal(job.id, jobId);
      if (job.audio)
        assert.equal(job.audio.length, audio.toString("base64").length);
      assert.equal(
        (await api("/agent/ai-jobs/" + jobId + "/result", result)).ok,
        true,
      );
      const final = await api("/ai/jobs/" + jobId);
      assert.equal(final.status, "done");
      if (job.audio) {
        assert.equal(final.result.model, "base");
        assert.equal(final.result.fallback, true);
      } else assert.equal(final.result.model, undefined);
    }
    assert.equal(
      (await db.prepare("SELECT COUNT(*) n FROM file_chunks").first()).n,
      0,
    );
    console.log("PASS workerd D1 voz");
  } finally {
    await m.dispose();
  }
})();
