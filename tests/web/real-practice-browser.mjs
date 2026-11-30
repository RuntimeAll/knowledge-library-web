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
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash = /^[0-9a-f]{64}$/;
assert(args.length === 2 && args[0] === "--run-id" && /^prd102-real-[0-9a-f]{32}$/.test(testRunId));
assert(process.env.KB_BASE_URL === "http://127.0.0.1:28086" &&
  process.env.HOME?.endsWith("/.runtime/development/v1/home"), "Run only through the local controller");
const runtime = dirname(process.env.HOME);
const workerRoot = join(runtime, "prd102-model", "worker", testRunId);
const evidence = join(runtime, "evidence", testRunId + "-chromium");
const proof = join(runtime, "prd102-model", "probe");
const title = "四上简便运算练习";
const requirements = "四上简便运算，5页、5次练习。每次12道实际小题，按4组×3题排版。学生版与教师原位红答版均交付PDF。本地验收批次：" + testRunId;
const supplement = "只改第3次练习的第2组，其余题目和版式保持不变。";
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
assert.equal(sha(await protectedBytes(join(proof, "ready-registry.json"))), preflight.registrySha256);
const { owner } = JSON.parse(await protectedBytes(join(runtime, "private", "test-accounts.json")));
assert(owner?.username === "admin-test" && Number(owner.userId) > 1 && owner.password, "Expected the provisioned local test owner");
const workerDir = await lstat(workerRoot);
assert(workerDir.isDirectory() && workerDir.uid === process.getuid() && (workerDir.mode & 0o077) === 0,
  "The exact worker must initialize its own private batch directory first");
await mkdir(join(runtime, "evidence"), { recursive: true, mode: 0o700 });
// This permanent one-shot reservation prevents a new publish if a previous response was lost.
await mkdir(evidence, { mode: 0o700 });
const log = { status: "STARTED", testRunId, title, origin: base, viewport: { width: 390, height: 844 },
  steps: [], rounds: [], operations: [], pageErrors: [], escapedRequests: [], productionTargetsUsed: false };
const checkpoint = () => atomic(join(evidence, "receipt.json"), log);
const step = async (name, data = {}) => {
  log.steps.push({ name, at: new Date().toISOString(), ...data });
  await checkpoint();
};
const safe = (message) => String(message).replaceAll(owner.password, "[redacted]").slice(0, 350);
const states = [];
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

async function writeTarget(task) {
  assert(uuid.test(task.taskId) && uuid.test(task.currentSubmissionId));
  const { specSnapshot: spec } = task;
  assert.equal(task.state, "PENDING");
  assert.equal(spec.taskType, "PRACTICE");
  assert.equal(spec.title, title);
  assert(spec.requirements.includes(requirements), "Current immutable task input does not match this test");
  for (const [key, value] of Object.entries({
    subject: "MATH", grade: "G4", term: "FIRST", exerciseCount: 5, questionsPerExercise: 12, targetPageCount: 5,
  })) assert.equal(spec.parameters[key], value);
  assert.deepEqual(spec.deliverables.map(({ role, format }) => [role, format]), [["STUDENT", "PDF"], ["TEACHER", "PDF"]]);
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

function inspectArchive(result) {
  const { manifest } = result;
  const receipt = manifest.knowledgeReceipt;
  const data = receipt?.structuredContent;
  assert.equal(manifest.selfCheck?.status, "PASSED");
  assert(uuid.test(receipt.productWorkId) && uuid.test(receipt.productVersionId), "Missing archive work/version pair");
  assert.equal(data?.schemaVersion, "g4-practice-archive/v1");
  assert.deepEqual(receipt.sourceIds, []);
  assert.deepEqual([data.practiceCount, data.groupsPerPractice, data.questionsPerGroup, data.actualQuestionCount, data.groupCount], [5, 4, 3, 60, 20]);
  assert.equal(data.draftGroupRefs.length, 20);
  assert.equal(new Set(data.draftGroupRefs.map(ref => ref.questionId)).size, 20);
  assert.deepEqual(receipt.questionIds, data.draftGroupRefs.map(ref => ref.questionId));
  assert.equal(sha(canonical(data.practicePlan.pages)), data.practicePlan.planHash);
  assert(data.practicePlan.pages.length === 5 && data.practicePlan.pages.every(groups =>
    groups.length === 4 && groups.every(problems => problems.length === 3)));
  assert.equal(new Set(data.practicePlan.pages.flat(2).map(problem => problem.expression)).size, 60);
  const { files } = manifest;
  assert.deepEqual(files.map(f => f.role).sort(), ["STUDENT", "TEACHER"]);
  assert.equal(data.verifiedDownload.length, 2);
  const student = files.find(f => f.role === "STUDENT");
  assert.equal(files.find(f => f.role === "TEACHER").answerForFileId, student.fileId);
  for (const file of files) {
    const member = data.verifiedDownload.find(m => m.role === (file.role === "STUDENT" ? "MAIN" : "ANSWER_INLINE"));
    assert(file.productId && file.assetId && file.contentType === "application/pdf" && hash.test(file.sha256));
    assert.equal(file.pageCount, 5);
    for (const key of ["productId", "assetId", "sha256", "pageCount"]) assert.equal(String(member?.[key]), String(file[key]));
    assert.equal(Number(member.size), Number(file.size));
  }
  return { workId: receipt.productWorkId, versionId: receipt.productVersionId, files, ...data };
}

async function inspectFiles(page, files, tag, preview = true) {
  const saved = [];
  for (const file of files) {
    const row = page.locator(".file-row").filter({ has: page.getByText(file.name, { exact: true }) });
    await expect(row).toHaveCount(1);
    if (preview) {
      await row.getByRole("button", { name: "预览", exact: true }).click();
      const modal = page.getByRole("dialog", { name: file.name, exact: true });
      await expect(modal.getByText("第 1 / 5 页", { exact: true })).toBeVisible({ timeout: 30_000 });
      const canvas = modal.locator("canvas");
      await expect(canvas).toBeVisible();
      const next = modal.getByRole("button", { name: "下一页", exact: true });
      const prev = modal.getByRole("button", { name: "上一页", exact: true });
      for (let n = 1; n <= 5; n++) {
        if (n > 1) await next.click();
        await expect(modal.getByText("第 " + n + " / 5 页", { exact: true })).toBeVisible();
        await expect(n === 5 ? prev : next).toBeEnabled();
        await expect(modal.getByRole("alert")).toHaveCount(0);
        assert(await canvas.evaluate(el => {
          const { data } = el.getContext("2d").getImageData(0, 0, el.width, el.height);
          for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && Math.min(data[i], data[i + 1], data[i + 2]) < 150) return true;
          return false;
        }), "PDF preview canvas was blank");
      }
      await modal.screenshot({ path: join(evidence, tag + "-" + file.role + "-preview-page5.png") });
      await modal.getByRole("button", { name: "关闭", exact: true }).click();
    }
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30_000 }),
      row.getByRole("button", { name: "下载", exact: true }).click(),
    ]);
    const path = join(evidence, tag + "-" + file.role + ".pdf");
    await download.saveAs(path);
    assert.equal(await download.failure(), null);
    const bytes = await readFile(path);
    assert(bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) && bytes.length === Number(file.size));
    assert.equal(sha(bytes), file.sha256);
    saved.push({ fileId: file.fileId, productId: file.productId, role: file.role, size: bytes.length,
      sha256: sha(bytes), pagesPreviewed: preview ? 5 : 0 });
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
async function checkConfig(panel) {
  for (const [field, value] of [["练习次数", "5"], ["每次小题数", "12"], ["目标页数", "5"]])
    await expect(panel.getByLabel(field)).toHaveValue(value);
  await expect(panel.getByLabel("答案方式")).toHaveValue("INLINE");
  await expect(panel.getByLabel("资料模板")).toHaveValue("");
}

try {
  await checkpoint();
  browser = await chromium.launch({ headless: true });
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
  await page.getByLabel("账号", { exact: true }).fill(owner.username);
  await page.getByLabel("密码", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.getByRole("button", { name: "做专项练习", exact: true }).click();
  const panel = page.locator(".config-card");
  await checkConfig(panel);
  await panel.getByPlaceholder("输入资料名称").fill(title);
  await page.getByLabel("制作要求", { exact: true }).fill(requirements);
  const publish = page.getByRole("button", { name: "确认并发布", exact: true });
  await expect(publish).toBeEnabled();
  await page.screenshot({ path: join(evidence, "first-config.png"), fullPage: true });
  const created = await action(page, "/tasks", publish);
  const taskId = created.newTaskId || created.taskId;
  assert(uuid.test(taskId));
  await step("published-from-workspace", { taskId });
  await page.waitForURL(taskURL(taskId));
  const firstTask = await readTask(page, taskId);
  assert.equal(firstTask.revision, 1);
  const target1 = await writeTarget(firstTask);
  const result1 = await waitForWorker(page, target1);
  const first = inspectArchive(result1);
  assert.deepEqual([first.createdDraftGroups, first.reusedDraftGroups, first.previousProduct, first.practicePlan.changedGroup], [20, 0, null, null]);
  log.rounds.push({ ...target1, resultId: result1.resultId, manifestHash: result1.manifestHash,
    workId: first.workId, versionId: first.versionId, files: await inspectFiles(page, first.files, "round-1") });
  await step("first-result-previewed-and-downloaded");

  await page.getByRole("button", { name: "继续制作", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "继续制作 · 核对配置", exact: true });
  await dialog.getByLabel("本轮补充要求").fill(supplement);
  await checkConfig(dialog);
  await dialog.screenshot({ path: join(evidence, "second-config.png") });
  const continued = await action(page, "/tasks/" + taskId + "/continue", dialog.getByRole("button", { name: "确认继续制作", exact: true }));
  const nextTaskId = continued.newTaskId || continued.taskId;
  assert(uuid.test(nextTaskId));
  await step("continued-from-workspace", { taskId: nextTaskId });
  await page.waitForURL(taskURL(nextTaskId));
  const nextTask = await readTask(page, nextTaskId);
  assert(nextTask.specSnapshot.requirements.includes(supplement));
  assert.equal(nextTaskId, taskId, "Continuing an unconfirmed result stays in its existing task");
  assert.equal(nextTask.revision, 2);
  const historyBeforeClaim = await readTask(page, taskId, "/rounds");
  const exactRound = historyBeforeClaim.rows.find(round => round.submissionId === nextTask.currentSubmissionId);
  assert.equal(exactRound?.revision, 2);
  assert.deepEqual(exactRound.inputEnvelope.basedOnResult, { resultId: result1.resultId,
    resultVersion: result1.resultVersion, manifestHash: result1.manifestHash });
  await step("verified-continuation-basis", { previousResultId: result1.resultId,
    previousManifestHash: result1.manifestHash, nextSubmissionId: nextTask.currentSubmissionId });
  const target2 = await writeTarget(nextTask);
  assert.notEqual(target2.submissionId, target1.submissionId);
  const result2 = await waitForWorker(page, target2);
  const second = inspectArchive(result2);
  assert.notEqual(result2.resultId, result1.resultId);
  assert.notEqual(second.versionId, first.versionId);
  assert.equal(second.workId, first.workId);
  assert.deepEqual(second.previousProduct, {
    productWorkId: first.workId, productVersionId: first.versionId, planHash: first.practicePlan.planHash,
  });
  assert.deepEqual(second.practicePlan.changedGroup, { exercise: 3, group: 2 });
  assert.deepEqual([second.createdDraftGroups, second.reusedDraftGroups], [1, 19]);
  for (const [exercise, groups] of second.practicePlan.pages.entries()) {
    for (const [group, problems] of groups.entries()) {
      const before = first.practicePlan.pages[exercise][group];
      if (exercise === 2 && group === 1) {
        assert(problems.every(problem => before.every(old => old.expression !== problem.expression)));
        assert.notEqual(second.draftGroupRefs[9].questionId, first.draftGroupRefs[9].questionId);
      } else {
        assert.deepEqual(problems, before);
        assert.deepEqual(second.draftGroupRefs[exercise * 4 + group], first.draftGroupRefs[exercise * 4 + group]);
      }
    }
  }
  log.rounds.push({ ...target2, resultId: result2.resultId, manifestHash: result2.manifestHash,
    workId: second.workId, versionId: second.versionId, changedGroup: second.practicePlan.changedGroup,
    files: await inspectFiles(page, second.files, "round-2") });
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
  await page.goto(taskURL(nextTaskId));
  await action(page, "/tasks/" + nextTaskId + "/confirm", page.getByRole("button", { name: "确认完成", exact: true }));
  await expect(page.getByRole("heading", { name: "已完成", exact: true })).toBeVisible();
  const confirmed = await readTask(page, nextTaskId);
  assert.equal(confirmed.state, "COMPLETED");
  assert.equal(confirmed.currentResultId, result2.resultId);
  assert.deepEqual(log.pageErrors, []);
  assert.deepEqual(log.escapedRequests, []);
  log.status = "PASSED";
  await step("round-2-confirmed", { resultId: result2.resultId });
  console.log(JSON.stringify({ status: log.status, testRunId, rounds: log.rounds.length, evidence }));
} catch (error) {
  log.status = "FAILED";
  log.error = safe(error?.message ?? error);
  await checkpoint();
  console.error(JSON.stringify({ status: log.status, testRunId, error: log.error, evidence }));
  process.exitCode = 1;
} finally {
  await browser?.close();
}

