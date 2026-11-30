import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

assert.equal(process.env.KB_BASE_URL,"http://127.0.0.1:28086");
assert(process.env.HOME?.endsWith("/.runtime/development/v1/home"));
const browser = await chromium.launch({ headless:true,timeout:4500 });
try {
  const context = await browser.newContext({ serviceWorkers:"block" });
  const page = await context.newPage();
  const requests = [];
  await context.route("**/*", route=>{requests.push(route.request().url());return route.abort();});
  await page.setContent("<main><h1>开发浏览器启动探针</h1></main>");
  assert.equal(await page.getByRole("heading").innerText(),"开发浏览器启动探针");
  assert.deepEqual(requests,[]);
  console.log(JSON.stringify({browser:"chromium", launched:true, rendered:true, networkRequests:0}));
} finally { await browser.close(); }
