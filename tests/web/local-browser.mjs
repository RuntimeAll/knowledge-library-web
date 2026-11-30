import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { dirname, join } from "node:path";

const base = "http://127.0.0.1:5296";
if (process.env.KB_BASE_URL !== "http://127.0.0.1:28086" || !process.env.HOME?.endsWith('/.runtime/development/v1/home')) throw new Error("仅在隔离开发环境执行");
const runtime = dirname(process.env.HOME);
const out = join(runtime,'evidence','prd102-web-browser-' + crypto.randomUUID());
await mkdir(out,{recursive:true});
const creds = JSON.parse(await readFile(runtime+"/private/test-accounts.json","utf8"));
const browser = await chromium.launch({headless:true});
const results = [];
const errs = [];
const escapedRequests = [];
async function contextFor(viewport) {
  const context = await browser.newContext({viewport, serviceWorkers:"block"});
  await context.route("**/*", route=>{
    const url = new URL(route.request().url());
    if (url.origin === base || url.protocol === "blob:" || url.protocol === "data:") return route.continue();
    escapedRequests.push(url.origin);
    return route.abort();
  });
  return context;
}
const badge = "prd102-web-" + crypto.randomUUID();
let original;
const readPrefs = async page => page.evaluate(async ()=>{
  const auth = JSON.parse(localStorage.getItem("knowledge-library:web-auth:v2:/api")).token;
  const req = await fetch("/api/knowledge/task-center/workspace-preferences",{headers:{Authorization:"Bearer "+auth}});
  const data = await req.json(); if(data.code!==200)throw Error(data.msg);
  return data.data;
});
async function login(page,account){
  await page.goto(base);
  await page.getByLabel("账号",{exact:true}).fill(account.username);
  await page.getByLabel("密码",{exact:true}).fill(account.password);
  await page.getByRole("button",{name:"登录",exact:true}).click();
  await expect(page.getByText("今天想制作什么资料？")).toBeVisible();
  await expect(page.getByRole("button",{name:"资料类型"})).toBeVisible();
}
async function restore(page) {
  if(!original)return;
  const current=await readPrefs(page);
  const res=await page.evaluate(async ({rowVersion, prefs})=>{
    const auth=JSON.parse(localStorage.getItem("knowledge-library:web-auth:v2:/api")).token;
    const r=await fetch("/api/knowledge/task-center/workspace-preferences",{method:"PUT",headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},body:JSON.stringify({expectedRowVersion:rowVersion,preferences:prefs})});
    return (await r.json()).code;
  },{rowVersion:current.rowVersion,prefs:original.preferences});
  assert.equal(res,200,"restore preflight test preference");
}
async function inspectReflow(page, width) {
  await expect(page.locator(".practice-summary")).toContainText("5 次练习 × 每次 12 小题，共 60 题，目标 5 页");
  await expect(page.locator(".practice-summary")).toContainText("学生版与教师版同组");
  assert(await page.evaluate(() => {
    const input = document.querySelector(".composer-dock");
    const panel = document.querySelector(".config-card");
    if (!input || !panel) return false;
    return getComputedStyle(input).position === "static" &&
      input.getBoundingClientRect().top >= panel.getBoundingClientRect().bottom &&
      document.documentElement.scrollWidth <= innerWidth;
  }), "The composer must follow the configuration card without covering it");
  await page.screenshot({path:out+`/practice-${width}.png`,fullPage:true});
  results.push(`核对配置：${width}px 输入区不遮挡，整册 60 题及配套摘要可见`);
}

try{
  for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
    const context=await contextFor(viewport);
    const page=await context.newPage();
    page.on("pageerror",e=>errs.push(e.message));
    await login(page,creds.owner);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+`/home-${viewport.width}.png`});
    await page.getByRole("button",{name:"资料类型",exact:true}).click();
    for(const text of ["自动识别","专项练习","举一反三","作业批改","错题收集"]) await expect(page.locator(".type-pick").filter({hasText:text})).toBeVisible();
    if(viewport.width===390){
      original=await readPrefs(page);
      try {
        const prior=original.preferences.typeDefaults?.VARIANT?.parameters?.variantCount ?? 2;
        const count=prior===4?3:4;
        await page.getByLabel('制作要求').fill('以原草稿偏好继续核对');
        await page.getByRole("button",{name:"举一反三常用配置"}).click();
        const dlg=page.getByRole("dialog",{name:/举一反三.*常用配置/});
        await expect(dlg).toBeVisible();
        await expect(dlg.getByLabel("同类变式")).toHaveValue(String(prior));
        await dlg.getByLabel("同类变式").fill(String(count));
        await dlg.getByLabel("答案方式").selectOption("SEPARATE");
        await expect(dlg.getByLabel("资料模板")).toBeVisible();
        await page.screenshot({path:out+"/variant-common-390.png"});
        await dlg.getByRole("button",{name:"保存常用配置"}).click();
        await expect(dlg).toHaveCount(0);
        const saved=await readPrefs(page);
        assert.equal(saved.preferences.typeDefaults.VARIANT.parameters.variantCount,count);
        assert.equal(saved.preferences.typeDefaults.VARIANT.answerMode,"SEPARATE");
        await page.reload();
        await expect(page.getByLabel('制作要求')).toHaveValue('以原草稿偏好继续核对');
        await page.getByRole('button',{name:'资料类型',exact:true}).click();
        await page.locator(".type-pick").filter({hasText:"举一反三"}).click();
        await page.getByRole("button",{name:"核对配置",exact:true}).click();
        await expect(page.getByRole("button",{name:"调整本次配置"})).toBeVisible();
        assert.equal(await page.locator(".config-card").getByLabel("同类变式").inputValue(),String(prior));
        await page.getByRole("button",{name:"调整本次配置"}).click();
        const local=page.getByRole("dialog",{name:/举一反三.*本次配置/});
        await local.getByLabel("同类变式").fill("5");
        await local.getByRole("button",{name:"应用于本次"}).click();
        await expect(page.locator(".config-card").getByLabel("同类变式")).toHaveValue("5");
        assert.equal((await readPrefs(page)).preferences.typeDefaults.VARIANT.parameters.variantCount,count);
        await page.getByRole("button",{name:"打开任务记录"}).click();
        await page.getByRole("button",{name:"新建任务"}).click();
        await page.getByRole("button",{name:"资料类型",exact:true}).click();
        await page.locator(".type-pick").filter({hasText:"举一反三"}).click();
        await page.getByRole("button",{name:"核对配置",exact:true}).click();
        await expect(page.locator(".config-card").getByLabel("同类变式")).toHaveValue(String(count));
        await expect(page.locator(".config-card").getByLabel("答案方式")).toHaveValue("SEPARATE");
        await page.getByLabel("制作要求").fill(badge);
        await page.reload();
        await expect(page.getByLabel("制作要求")).toHaveValue(badge);
      } finally { await restore(page); original=undefined; }
      results.push("真实 API：变式常用保存、当前草稿隔离、新任务应用、刷新恢复");
      await page.getByRole("button",{name:"打开任务记录"}).click();
      await page.getByRole("button",{name:"新建任务"}).click();
      await page.getByRole("button",{name:"做专项练习"}).click();
      await inspectReflow(page,viewport.width);
    } else {
      await page.getByRole("button",{name:"做专项练习"}).click();
      await expect(page.locator(".config-card").getByLabel("练习次数")).toHaveValue("5");
      await expect(page.locator(".config-card").getByLabel("每次小题数")).toHaveValue("12");
      await expect(page.locator(".config-card").getByLabel("目标页数")).toHaveValue("5");
      const practiceReady = await page.evaluate(async ()=>{
        const auth = JSON.parse(localStorage.getItem("knowledge-library:web-auth:v2:/api")).token;
        const res = await fetch("/api/knowledge/task-center/skills",{headers:{Authorization:"Bearer "+auth}});
        const body = await res.json();
        if (body.code!==200) throw Error("资料类型读取失败");
        const practice = body.data.find(row=>row.taskType==="PRACTICE");
        const sample = practice.executionCriteria?.filter(rule =>
          rule.subject==="MATH" && rule.parametersMatch.exerciseCount===5 &&
          rule.parametersMatch.questionsPerExercise===12 && rule.parametersMatch.targetPageCount===5
        );
        return {sample: sample?.length === 1, broad:practice.executionReady};
      });
      const publish = page.getByRole("button",{name:"确认并发布"});
      if (practiceReady.sample || practiceReady.broad) await expect(publish).toBeEnabled();
      else await expect(publish).toBeDisabled();
      if (practiceReady.sample && !practiceReady.broad) {
        await page.locator(".config-card").getByLabel("练习次数").fill("6");
        await expect(publish).toBeDisabled();
        await page.locator(".config-card").getByLabel("练习次数").fill("5");
        await expect(publish).toBeEnabled();
      }
      await inspectReflow(page,viewport.width);
      results.push("专项样例配置 5页/5次/12道；发布按钮与服务器能力状态一致");
    }
    await context.close();
  }
  const peerContext=await contextFor({width:390,height:844});
  const peer=await peerContext.newPage();
  await login(peer,creds.worker);
  await expect(peer.getByLabel("制作要求")).not.toHaveValue(badge);
  await peerContext.close();
  results.push("第二账号不显示第一账号未发布草稿");
  assert.deepEqual(errs,[]);
  assert.deepEqual(escapedRequests,[]);
  console.log(JSON.stringify({results,evidence:out,viewports:[390,1280],pageErrors:errs,professionalRuns:0,productionTargetsUsed:false}));
} catch (e) {
  const safe = [creds.owner?.password, creds.worker?.password].filter(Boolean)
    .reduce((text,secret)=>text.replaceAll(secret,'[redacted]'),String(e?.message ?? e));
  console.error(safe);
  process.exitCode = 1;
} finally {await browser.close();}

