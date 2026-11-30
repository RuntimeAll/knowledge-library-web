/* global fetch, localStorage */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";

const base = "http://127.0.0.1:5296";
const tc = "/api/knowledge/task-center";
const args = process.argv.slice(2);
const testRunId = args[1];
const subject = args[3];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash = /^[0-9a-f]{64}$/;
const asset = /^[1-9][0-9]*$/;
assert(args.length === 4 && args[0] === "--run-id" && /^prd102-real-[0-9a-f]{32}$/.test(testRunId) &&
  args[2] === "--subject" && ["MATH", "SCIENCE"].includes(subject),
"Usage: --run-id <sealed local grading run> --subject MATH|SCIENCE");

assert(process.env.KB_BASE_URL === "http://127.0.0.1:28086" &&
  process.env.HOME?.endsWith("/.runtime/development/v1/home"), "Run only through the local controller");
const runtime = dirname(process.env.HOME);
const workerRoot = join(runtime, "prd102-model", "worker", testRunId);
const evidence = join(runtime, "evidence", testRunId + "-chromium");
const proof = join(runtime, "prd102-model", "probe");
const isMath = subject === "MATH", label = isMath ? "数学" : "科学";
const title = "本地验收 · " + label + "作业批改";
const requirements = (isMath
  ? "核对两页数学填空，每页各 2 小题，按原题号逐项核对最终答案；过程笔误单列，保留原图及页序。"
  : "独立核对两页科学作答 PDF 的图表、数据、单位和选项，在原卷圈注明确错处。") +
  "不评分，不猜未答，交付批改 PDF 与独立说明 PDF。本地验收批次：" + testRunId;
const supplement = isMath ? "用新增附件替换第2页。" : "用新增附件替换原作答PDF。";
const firstNames = isMath ? ["math-page1.png", "math-page2.png"] : ["science-two-pages.pdf"];
const correctionName = isMath ? "math-page2-corrected.png" : "science-two-pages-corrected.pdf";
const fixture = join(runtime, "prd102-grading-acceptance-fixture-v2");
const expectedMappingId = isMath ? "prd102-math-fill-images" : "prd102-science-original-pdf";
const expectedParameters = { subject, gradingMode: "FINAL_ANSWER", referenceAnswer: "INDEPENDENT_CHECK",
  scoringRule: "NONE", explain: "VISIBLE_EVIDENCE" };
const expectedDeliverables = [["marked", "MAIN", "PDF"], ["report", "REPORT", "PDF"]];

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const canonical = (v) => {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  return JSON.stringify(v);
};

async function protectedBytes(path) {
  const st = await lstat(path);
  assert(st.isFile() && (st.mode & 0o077) === 0 && st.uid === process.getuid(), "Expected an owned private receipt");
  return readFile(path);
}
async function atomic(path, payload) {
  const temp = path + "." + randomUUID() + ".tmp";
  const fd = await open(temp, "wx", 0o600);
  try {
    try {
      await fd.writeFile(JSON.stringify(payload, null, 2) + "\n");
      await fd.sync();
    } finally {
      await fd.close();
    }
    await rename(temp, path);
  } finally {
    await unlink(temp).catch((err) => { if (err.code !== "ENOENT") throw err; });
  }
}
const preflight = JSON.parse(await protectedBytes(join(proof, "preflight.json")));
assert(preflight.testRunId === testRunId && preflight.status === "PASSED" && hash.test(preflight.registrySha256),
  "The selected run lacks a passed local preflight");
const registryBytes = await protectedBytes(join(proof, "ready-registry.json"));
assert.equal(sha(registryBytes), preflight.registrySha256);
const registry = JSON.parse(registryBytes);
assert.equal(registry.schemaVersion, "task-production-registry/v1");
assert.equal(registry.mappings.length, 1);
const mapping = registry.mappings[0];
assert.equal(mapping.verified, true);
assert.equal(mapping.taskType, "GRADING");
assert.equal(mapping.subject, subject);
assert.equal(mapping.requiresEmptyTemplate, true);
assert.deepEqual(mapping.capabilityRef, preflight.capabilityRef);
assert.equal(mapping.capabilityRef.mappingId, expectedMappingId);
for (const [key, value] of Object.entries(expectedParameters)) {
  if (key !== "subject") assert.equal(mapping.parametersMatch[key], value);
}
assert.deepEqual(mapping.deliverablesMatch.map(({key, role, format}) => [key, role, format]), expectedDeliverables);
const { owner, worker } = JSON.parse(await protectedBytes(join(runtime, "private", "test-accounts.json")));
assert(owner?.username === "admin-test" && Number(owner.userId) > 1 && owner.password);
assert(worker?.username === "admin-test-2" && Number(worker.userId) > 1 && worker.password && worker.userId !== owner.userId);
const inputDir = await lstat(fixture);
assert(inputDir.isDirectory() && inputDir.uid === process.getuid() && (inputDir.mode & 0o022) === 0);
const originalFacts = new Map();
for (const name of [...firstNames, correctionName]) {
  const path = join(fixture, name);
  const stat = await lstat(path);
  assert(stat.isFile() && stat.uid === process.getuid() && (stat.mode & 0o022) === 0);
  const bytes = await readFile(path);
  const prefix = isMath ? Buffer.from("89504e470d0a1a0a", "hex") : Buffer.from("%PDF-");
  assert(bytes.subarray(0, prefix.length).equals(prefix), "Unexpected grading original signature");
  originalFacts.set(name, { name, path, sha256: sha(bytes), size: bytes.length,
    contentType: isMath ? "image/png" : "application/pdf", pageCount: isMath ? 1 : 2 });
}
assert.equal(new Set([...originalFacts.values()].map(fact => fact.sha256)).size, originalFacts.size);

const workerDir = await lstat(workerRoot);
assert(workerDir.isDirectory() && workerDir.uid === process.getuid() && (workerDir.mode & 0o077) === 0,
  "The exact worker must initialize its own private batch directory first");
await mkdir(join(runtime, "evidence"), { recursive: true, mode: 0o700 });
// Keep the original evidence immutable. A pre-claim interruption can be
// recovered exactly once, without another upload or first publish.
let evidenceRoot = evidence;
let prior = null;
try {
  await mkdir(evidence, { mode: 0o700 });
} catch (err) {
  if (err.code !== "EEXIST") throw err;
  prior = JSON.parse(await protectedBytes(join(evidence, "receipt.json")));
  assert(prior.testRunId === testRunId && prior.subject === subject && prior.origin === base &&
    prior.status === "FAILED" && prior.rounds.length === 0 && prior.operations.length === 1 &&
    prior.operations[0].path === tc + "/tasks" && prior.states?.length === 1 && prior.states[0].state === "PENDING",
    "Only an exact pre-claim interruption can be resumed; never republish this batch");
  evidenceRoot += "-resumed";
  await mkdir(evidenceRoot, { mode: 0o700 });
}
const log = { status: "STARTED", testRunId, subject, title, origin: base, viewport: { width: 390, height: 844 },
  steps: prior?.steps ?? [], rounds: [], operations: prior?.operations ?? [], pageErrors: [], escapedRequests: [],
  productionTargetsUsed: false, resumedOriginalPublication: prior !== null };
const checkpoint = () => atomic(join(evidenceRoot, "receipt.json"), log);
const step = async (name, data = {}) => {
  log.steps.push({ name, at: new Date().toISOString(), ...data });
  await checkpoint();
};
const safe = (message) => String(message).replaceAll(owner.password, "[redacted]").replaceAll(worker.password, "[redacted]")
  .replace(/Bearer [^\s]+/gi, "Bearer [redacted]").slice(0, 350);
const states = prior?.states ?? [];
let browser;

async function readTask(page, id, tail = "") {
  assert(uuid.test(id));
  assert(tail === "" || tail === "/rounds" || /^\/results\/[0-9a-f-]{36}$/.test(tail));
  return page.evaluate(async (path) => {
    const token = JSON.parse(localStorage.getItem("knowledge-library:web-auth:v2:/api")).token;
    const response = await fetch(path, { headers: { Authorization: "Bearer " + token }, redirect: "error" });
    const body = await response.json();
    if (!response.ok || body.code !== 200) throw Error("Task read failed: " + response.status + "/" + body.code);
    return body.data;
  }, tc + "/tasks/" + id + tail);
}

async function writeTarget(task, attachments, text = requirements) {
  assert(uuid.test(task.taskId) && uuid.test(task.currentSubmissionId));
  const { specSnapshot: spec } = task;
  assert.equal(task.state, "PENDING");
  assert.equal(spec.taskType, "GRADING");
  assert.equal(spec.title, title);
  assert(spec.requirements.includes(text), "Immutable task input does not match this test");
  for (const [key, value] of Object.entries(expectedParameters)) assert.equal(spec.parameters[key], value);
  for (const field of ["materialTemplateSelection", "layoutVersionId", "referenceProduct"]) assert.equal(spec[field] ?? null, null);
  assert.deepEqual(spec.deliverables.map(({key, role, format}) => [key, role, format]), expectedDeliverables);
  assert.deepEqual(spec.productionCapabilityRef, preflight.capabilityRef);
  assert.deepEqual(spec.attachments.map(({assetId, order}) => [assetId, order]),
    attachments.map(({assetId}, index) => [assetId, index + 1]));
  const target = { testRunId, taskId: task.taskId, submissionId: task.currentSubmissionId };
  await step("exact-task-read", { ...target, revision: task.revision });
  await atomic(join(workerRoot, "target.json"), target);
  await step("exact-target-selected", target);
  return target;
}

async function waitForWorker(page, target) {
  const { taskId, submissionId } = target;
  const resultPath = join(workerRoot, "jobs", sha(canonical(target)), "verified-worker-result.json");
  let result;
  const deadline = Date.now() + 445_000;
  while (Date.now() < deadline) {
    const task = await readTask(page, taskId);
    assert.equal(task.currentSubmissionId, submissionId);
    if (states.at(-1)?.state !== task.state || states.at(-1)?.submissionId !== submissionId) {
      states.push({ taskId, submissionId, state: task.state, at: new Date().toISOString() });
      log.states = states;
      await checkpoint();
    }
    assert(!task.needsInput && task.state !== "TERMINATED", "Production stopped before the expected result");
    if (task.state === "AWAITING_CONFIRMATION") {
      try {
        const workerReceipt = JSON.parse(await protectedBytes(resultPath));
        assert.equal(workerReceipt.status, "AWAITING_CONFIRMATION");
        assert.equal(workerReceipt.testRunId, testRunId);
        assert.equal(workerReceipt.taskId, taskId);
        assert.equal(workerReceipt.submissionId, submissionId);
        assert.equal(workerReceipt.resultId, task.currentResultId);
        assert(uuid.test(workerReceipt.resultId) && hash.test(workerReceipt.manifestHash));
        result = await readTask(page, taskId, "/results/" + workerReceipt.resultId);
        assert.equal(result.resultId, workerReceipt.resultId);
        assert.equal(result.manifestHash, workerReceipt.manifestHash);
        assert.equal(sha(canonical(result.manifest)), result.manifestHash);
        break;
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
    }
    await sleep(1600);
  }
  assert(result, "No exact archived result with a verified worker receipt within the local wait");
  await page.getByRole("button", { name: "刷新状态", exact: true }).click();
  await expect(page.getByRole("heading", { name: "制作成品", exact: true })).toBeVisible({ timeout: 15_000 });
  return result;
}

function inspectArchive(result, sources, previousResult) {
  const { manifest } = result;
  const receipt = manifest.knowledgeReceipt;
  const data = receipt?.structuredContent;
  assert.equal(manifest.selfCheck?.status, "PASSED");
  assert.equal(receipt.productWorkId ?? null, null);
  assert.equal(receipt.productVersionId ?? null, null);
  assert.deepEqual(receipt.sourceIds, []);
  assert.deepEqual(receipt.questionIds, []);
  assert.equal(data?.schemaVersion, "owner-grading-archive/v1");
  assert.equal(data.scope, "OWNER_TASK");
  assert.equal(data.sharedCatalog, false);
  assert.equal(data.subject, subject);
  assert.equal(data.independentReview.method, "SEPARATE_MODEL_CONTEXT");
  for (const field of ["candidateSha256", "evidenceSha256"]) assert(hash.test(data.independentReview[field]));
  assert(hash.test(data.renderReceiptSha256));
  assert.deepEqual(data.previousResult, previousResult);
  assert.deepEqual(data.sources, sources.map(source => ({
    resourceId: "attachment-" + source.assetId, sha256: source.sha256, size: source.size,
    contentType: source.contentType, pageCount: source.pageCount,
  })));
  const { files } = manifest;
  assert.deepEqual(files.map(f => f.role), ["MAIN", "REPORT"]);
  assert.equal(data.stagedAssets.length, files.length);
  for (const file of files) {
    const staged = data.stagedAssets.find(member => member.role === file.role);
    assert(uuid.test(file.fileId) && typeof file.assetId === "string" && asset.test(file.assetId) &&
      file.contentType === "application/pdf" && hash.test(file.sha256));
    assert.equal(file.productId ?? null, null);
    assert.equal(file.answerForFileId ?? null, null);
    assert(Number.isSafeInteger(file.pageCount) && file.pageCount > 0 && file.pageCount <= 100);
    for (const key of ["assetId", "sha256", "pageCount", "contentType"]) assert.equal(staged?.[key], file[key]);
    assert.equal(Number(staged.size), Number(file.size));
  }
  assert.equal(files[0].pageCount, 2);
  assert.equal(new Set(files.map(file => file.assetId)).size, files.length);
  return {files, sources: data.sources, previousResult: data.previousResult,
    reviewSha256: data.independentReview.evidenceSha256, renderReceiptSha256: data.renderReceiptSha256};
}

async function inspectFiles(page, files, tag, preview = true) {
  const saved = [];
  for (const file of files) {
    const row = page.locator(".file-row").filter({ has: page.getByText(file.name, { exact: true }) });
    await expect(row).toHaveCount(1);
    if (preview) {
      await row.getByRole("button", { name: "预览", exact: true }).click();
      const modal = page.getByRole("dialog", { name: file.name, exact: true });
      const next = modal.getByRole("button", { name: "下一页", exact: true });
      const prev = modal.getByRole("button", { name: "上一页", exact: true });
      const canvas = modal.locator("canvas");
      for (let n = 1; n <= file.pageCount; n++) {
        if (n > 1) await next.click();
        await expect(modal.getByText("第 " + n + " / " + file.pageCount + " 页", { exact: true }))
          .toBeVisible({ timeout: 30_000 });
        if (n < file.pageCount) await expect(next).toBeEnabled({ timeout: 30_000 });
        else if (n > 1) await expect(prev).toBeEnabled({ timeout: 30_000 });
        await expect(canvas).toBeVisible();
        await expect.poll(() => canvas.evaluate(el => {
          const { data } = el.getContext("2d").getImageData(0, 0, el.width, el.height);
          for (let i = 0; i < data.length; i += 4)
            if (data[i + 3] > 200 && Math.min(data[i], data[i + 1], data[i + 2]) < 150) return true;
          return false;
        }), { timeout: 30_000, message: "Expected a nonblank rendered PDF page" }).toBe(true);
        await expect(modal.getByRole("alert")).toHaveCount(0);
        await modal.screenshot({ path: join(evidenceRoot, tag + "-" + file.role + "-preview-page" + n + ".png") });
      }
      await modal.getByRole("button", { name: "关闭", exact: true }).click();
    }
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      row.getByRole("button", { name: "下载", exact: true }).click(),
    ]);
    await download.saveAs(join(evidenceRoot, tag + "-" + file.role + ".pdf"));
    assert.equal(await download.failure(), null);
    const bytes = await readFile(join(evidenceRoot, tag + "-" + file.role + ".pdf"));
    assert(bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) && bytes.length === Number(file.size));
    assert.equal(sha(bytes), file.sha256);
    saved.push({ fileId: file.fileId, assetId: file.assetId, role: file.role, size: bytes.length,
      sha256: sha(bytes), pagesPreviewed: preview ? file.pageCount : 0 });
  }
  return saved;
}

async function action(page, suffix, button) {
  const path = tc + suffix;
  const match = (req) => req.method() === "POST" && new URL(req.url()).origin === base && new URL(req.url()).pathname === path;
  const [request] = await Promise.all([page.waitForRequest(match, { timeout: 30_000 }), button.click()]);
  const operationKey = request.postDataJSON()?.operationKey;
  assert(/^web-[a-z-]+-[0-9a-f-]{36}$/.test(operationKey));
  log.operations.push({ path, operationKey });
  await checkpoint();
  const response = await request.response();
  assert(response?.ok(), "Browser mutation did not return a successful response");
  const body = await response.json();
  assert.equal(body.code, 200, "Application rejected the UI action");
  assert(body.data, "Application did not return an operation receipt");
  return body.data;
}

const taskURL = (id) => base + "/#/task/" + id;
async function configureGrading(panel) {
  for (const [field, value] of [["学科", label], ["批改方式", "按最终答案核对"], ["核对答案", "独立验算"],
    ["评分细则", "不使用"], ["批改说明", "解释有证据的错处"]]) {
    const select = panel.getByRole("combobox", { name: new RegExp(`^${field}(?:\\s|$)`) });
    await select.selectOption({ label: value });
    await expect(select.locator("option:checked")).toHaveText(value);
  }
  await panel.getByLabel("资料模板").selectOption("");
  await expect(panel.getByLabel("资料模板")).toHaveValue("");
}

async function contextFor(account) {
  const context = await browser.newContext({ viewport: log.viewport, serviceWorkers: "block", acceptDownloads: true });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === base || url.protocol === "blob:" || url.protocol === "data:") return route.continue();
    log.escapedRequests.push(url.origin);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (err) => log.pageErrors.push(safe(err.message)));
  await page.goto(base);
  await page.getByLabel("账号", { exact: true }).fill(account.username);
  await page.getByLabel("密码", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.waitForFunction(username => JSON.parse(localStorage.getItem("knowledge-library:web-auth:v2:/api") || "null")
    ?.identity?.username === username, account.username, { timeout: 20_000 });
  return { context, page };
}

async function uploadOriginals(page, input, names) {
  const collected = [];
  const collect = response => {
    const url = new URL(response.url());
    if (url.origin === base && url.pathname === "/api/knowledge/asset/upload" &&
        response.request().method() === "POST") collected.push(response);
  };
  page.on("response", collect);
  try {
    await input.setInputFiles(names.map(name => originalFacts.get(name).path));
    await expect.poll(() => collected.length, { timeout: 30_000 }).toBe(names.length);
    const uploads = [];
    for (const [i, response] of collected.entries()) {
      const { path, ...facts } = originalFacts.get(names[i]);
      assert(path);
      const body = await response.json();
      assert(response.ok() && body.code === 200, "Browser upload was not accepted");
      const data = body.data;
      assert.equal(data.originalName, facts.name);
      assert.equal(data.purpose, "TASK_PRIVATE_INPUT");
      assert.equal(data.status, "READY");
      assert(typeof data.assetId === "string" && asset.test(data.assetId));
      assert.equal(data.sha256, facts.sha256);
      assert.equal(Number(data.fileSize), facts.size);
      assert.equal(data.contentType, facts.contentType);
      uploads.push({ ...facts, assetId: data.assetId });
    }
    assert.equal(new Set(uploads.map(upload => upload.assetId)).size, uploads.length);
    await step("originals-uploaded-and-verified", { files: uploads });
    return uploads;
  } finally {
    page.off("response", collect);
  }
}

async function checkDenied(page, paths) {
  const rows = await page.evaluate(async requests => {
    const token = JSON.parse(localStorage.getItem("knowledge-library:web-auth:v2:/api")).token;
    const checks = [];
    for (const path of requests) {
      const response = await fetch(path, { headers: { Authorization: "Bearer " + token }, redirect: "error" });
      const status = response.status;
      const code = (response.headers.get("content-type") || "").includes("json") ? (await response.json()).code : null;
      checks.push({ path, status, code });
    }
    return checks;
  }, paths);
  for (const row of rows) assert([403, 404].includes(row.status) || [403, 404].includes(row.code),
    "Private grading resource unexpectedly available: " + row.path);
  return rows.length;
}

async function verifyPrivateScope(ownerPage, taskId, originals, roundFiles, resultIds) {
  const generic = [...originals, ...roundFiles].flatMap(row => {
    assert(typeof row.assetId === "string" && asset.test(row.assetId));
    return ["", "/preview", "/content"].map(suffix => "/api/knowledge/asset/" + row.assetId + suffix);
  });
  const ownerGenericDenied = await checkDenied(ownerPage, generic);
  const { page, context } = await contextFor(worker);
  try {
    const taskPath = tc + "/tasks/" + taskId;
    const scoped = [taskPath, ...resultIds.map(id => taskPath + "/results/" + id),
      ...roundFiles.map(file => taskPath + "/files/" + file.fileId)];
    const otherIdentityDenied = await checkDenied(page, [...generic, ...scoped]);
    await step("owner-task-access-boundary", { ownerGenericDenied, otherIdentityDenied });
  } finally {
    await context.close();
  }
}

try {
  await checkpoint();
  browser = await chromium.launch({ headless: true });
  const { page } = await contextFor(owner);
  let initial, taskId, target1;
  if (prior) {
    const published = prior.steps.filter(step => step.name === "published-from-workspace");
    const selected = prior.steps.filter(step => step.name === "exact-target-selected");
    const originals = prior.steps.filter(step => step.name === "originals-uploaded-and-verified");
    assert(published.length === 1 && selected.length === 1 && originals.length === 1);
    taskId = published[0].taskId;
    target1 = { testRunId, taskId, submissionId: selected[0].submissionId };
    assert(uuid.test(taskId) && uuid.test(target1.submissionId) && selected[0].testRunId === testRunId &&
      selected[0].taskId === taskId && prior.states[0].taskId === taskId &&
      prior.states[0].submissionId === target1.submissionId);
    assert.deepEqual(JSON.parse(await protectedBytes(join(workerRoot, "target.json"))), target1);
    initial = originals[0].files;
    assert.deepEqual(initial.map(({name}) => name), firstNames);
    for (const source of initial) {
      const {path, ...expected} = originalFacts.get(source.name);
      assert(path && asset.test(source.assetId));
      assert.deepEqual(source, {...expected, assetId: source.assetId});
    }
    await page.goto(taskURL(taskId));
    const saved = await readTask(page, taskId);
    assert.equal(saved.revision, 1);
    assert.equal(saved.currentSubmissionId, target1.submissionId);
    assert.deepEqual(saved.specSnapshot.productionCapabilityRef, preflight.capabilityRef);
    assert.deepEqual(saved.specSnapshot.attachments.map(({assetId, order}) => [assetId, order]),
      initial.map(({assetId}, index) => [assetId, index + 1]));
    assert.equal(saved.specSnapshot.requirements, requirements);
    await step("resumed-original-publication", target1);
  } else {
    await page.getByRole("button", { name: "批改作业", exact: true }).click();
    await page.getByLabel("制作要求", { exact: true }).fill(requirements);
    initial = await uploadOriginals(page,
      page.getByRole("region", { name: "任务输入" }).locator("input[type=file]"), firstNames);
    await expect(page.locator(".reference-tray .attachment")).toHaveCount(firstNames.length);
    await expect(page.locator(".reference-tray .attachment small")).toHaveCount(0);
    await page.getByRole("button", { name: "核对配置", exact: true }).click();
    const panel = page.locator(".config-card");
    await expect(panel.getByRole("heading", { name: "作业批改", exact: true })).toBeVisible();
    await configureGrading(panel);
    await panel.getByPlaceholder("输入资料名称").fill(title);
    const publish = page.getByRole("button", { name: "确认并发布", exact: true });
    await expect(publish).toBeEnabled();
    await page.screenshot({ path: join(evidenceRoot, "first-config.png"), fullPage: true });
    const created = await action(page, "/tasks", publish);
    taskId = created.newTaskId || created.taskId;
    assert(uuid.test(taskId));
    await step("published-from-workspace", { taskId });
    await page.waitForURL(taskURL(taskId));
    const firstTask = await readTask(page, taskId);
    assert.equal(firstTask.revision, 1);
    target1 = await writeTarget(firstTask, initial);
  }
  const result1 = await waitForWorker(page, target1);
  assert.equal(result1.resultVersion, 1);
  const first = inspectArchive(result1, initial, null);
  log.rounds.push({ ...target1, resultId: result1.resultId, manifestHash: result1.manifestHash,
    sources: first.sources, reviewSha256: first.reviewSha256, renderReceiptSha256: first.renderReceiptSha256,
    files: await inspectFiles(page, first.files, "round-1") });
  await step("first-result-previewed-and-downloaded");

  await page.getByRole("button", { name: "继续制作", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "继续制作 · 核对配置", exact: true });
  await dialog.getByLabel("本轮补充要求").fill(supplement);
  const correction = await uploadOriginals(page, dialog.getByLabel("本轮新增参考"), [correctionName]);
  await expect(dialog.getByText(correctionName + " · 已上传", { exact: true })).toBeVisible();
  await configureGrading(dialog);
  await dialog.screenshot({ path: join(evidenceRoot, "second-config.png") });
  const continued = await action(page, "/tasks/" + taskId + "/continue",
    dialog.getByRole("button", { name: "确认继续制作", exact: true }));
  const nextTaskId = continued.newTaskId || continued.taskId;
  assert.equal(nextTaskId, taskId, "Continuing an unconfirmed result stays in its existing task");
  await expect(dialog).toHaveCount(0);
  await step("continued-from-workspace", { taskId });
  const nextTask = await readTask(page, taskId);
  assert(nextTask.specSnapshot.requirements.includes(supplement));
  assert.equal(nextTask.revision, 2);
  const historyBeforeClaim = await readTask(page, taskId, "/rounds");
  const exactRound = historyBeforeClaim.rows.find(round => round.submissionId === nextTask.currentSubmissionId);
  assert.equal(exactRound?.revision, 2);
  const basis = { resultId: result1.resultId, resultVersion: result1.resultVersion, manifestHash: result1.manifestHash };
  assert.deepEqual(exactRound.inputEnvelope.basedOnResult, basis);
  await step("verified-continuation-basis", { ...basis, nextSubmissionId: nextTask.currentSubmissionId });
  const target2 = await writeTarget(nextTask, [...initial, ...correction], supplement);
  assert.notEqual(target2.submissionId, target1.submissionId);
  const result2 = await waitForWorker(page, target2);
  assert.notEqual(result2.resultId, result1.resultId);
  assert.equal(result2.resultVersion, 2);
  assert.notEqual(result2.executionId, result1.executionId);
  const previous = { taskId, submissionId: target1.submissionId, executionId: result1.executionId, ...basis };
  const active = isMath ? [initial[0], correction[0]] : correction;
  const second = inspectArchive(result2, active, previous);
  assert.notEqual(second.files[0].sha256, first.files[0].sha256);
  if (!isMath) assert.equal(second.files[0].sha256, correction[0].sha256,
    "After the synthetic science correction, no annotations are needed; the original PDF bytes must be retained");
  log.rounds.push({ ...target2, resultId: result2.resultId, manifestHash: result2.manifestHash,
    sources: second.sources, previousResult: second.previousResult, reviewSha256: second.reviewSha256,
    renderReceiptSha256: second.renderReceiptSha256, files: await inspectFiles(page, second.files, "round-2") });
  await step("continued-result-previewed-and-downloaded");

  await page.getByRole("button", { name: "制作历史", exact: true }).click();
  const oldRound = page.locator(".round-row").filter({ has: page.locator("a[href*='" + result1.resultId + "']") });
  await oldRound.getByRole("link", { name: "查看成品", exact: true }).click();
  await expect(page.getByRole("heading", { name: "历史成品文件", exact: true })).toBeVisible();
  await expect(page.locator(".historical-requirements")).toHaveText(requirements);
  const old = await readTask(page, taskId, "/results/" + result1.resultId);
  assert.equal(old.manifestHash, result1.manifestHash);
  assert.deepEqual(old.manifest.files, first.files);
  const historicalFiles = await inspectFiles(page, first.files, "historical-round-1", false);
  await step("old-exact-result-retained", { resultId: old.resultId, files: historicalFiles });
  await verifyPrivateScope(page, taskId, [...initial, ...correction], [...first.files, ...second.files],
    [result1.resultId, result2.resultId]);
  await page.goto(taskURL(taskId));
  await action(page, "/tasks/" + taskId + "/confirm", page.getByRole("button", { name: "确认完成", exact: true }));
  await expect(page.getByRole("heading", { name: "已完成", exact: true })).toBeVisible();
  const confirmed = await readTask(page, taskId);
  assert.equal(confirmed.state, "COMPLETED");
  assert.equal(confirmed.currentResultId, result2.resultId);
  assert.deepEqual(log.pageErrors, []);
  assert.deepEqual(log.escapedRequests, []);
  log.status = "PASSED";
  await step("round-2-confirmed", { resultId: result2.resultId });
  console.log(JSON.stringify({ status: log.status, testRunId, subject, rounds: log.rounds.length, evidence: evidenceRoot }));

} catch (error) {
  log.status = "FAILED";
  log.error = safe(error?.message ?? error);
  await checkpoint();
  console.error(JSON.stringify({ status: log.status, testRunId, error: log.error, evidence: evidenceRoot }));
  process.exitCode = 1;
} finally {
  await browser?.close();
}

