import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
const require = createRequire(import.meta.url);
const {
  initPreContext,
  preJs,
  preHtml,
  parseJson,
} = require("@dcloudio/uni-cli-shared");
const { parse: parseSfc } = require("@vue/compiler-sfc");
const { values } = parseArgs({
  options: { "output-root": { type: "string" } },
});
const outputRoot =
  values["output-root"] || process.env.KB_WEB_OUTPUT_ROOT || "dist/build";
const mpOutput =
  process.env.KB_WEB_MP_OUTPUT || path.join(outputRoot, "mp-weixin");
const appOutput = process.env.KB_WEB_APP_OUTPUT || path.join(outputRoot, "app");
const nonWebPlatforms = ["mp-weixin", "app"];
const requiredSharedPages = [
  "pages/login/index",
  "pages/index/index",
  "pages/library/index",
  "pages/records/index",
  "pages/history/index",
  "pages/mine/index",
  "pages/configure/index",
  "pages/record-detail/index",
  "pages/resource-detail/index",
  "pages/product-detail/index",
  "pages/result/index",
  "pages/templates/index",
  "pages/template-preview/index",
  "pages/publication/index",
  "pages/settings/index",
  "pages/tools/index",
  "pages/ui/index",
  "pages/task-center/index",
  "pages/task-center/compose",
  "pages/task-center/conversation",
  "pages/task-center/task",
];
const h5OnlyPages = ["pages/foundation/index", "pages/about/index"];
const requiredTabs = [
  { pagePath: "pages/index/index", text: "工作台" },
  { pagePath: "pages/library/index", text: "成品库" },
  { pagePath: "pages/records/index", text: "记录" },
  { pagePath: "pages/mine/index", text: "我的" },
];
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((e) =>
        e.isDirectory()
          ? walk(path.join(dir, e.name))
          : [path.join(dir, e.name)],
      ),
    )
  ).flat();
}
for (const file of await walk("src/core")) {
  assert.doesNotMatch(
    await readFile(file, "utf8"),
    /\b(?:document|window|uni)\s*\.|from\s+['"](?:vue|pinia|@dcloudio)/,
    `${file}: core must remain platform independent`,
  );
}
for (const dir of ["src/pages", "src/components"]) {
  for (const file of await walk(dir)) {
    if (file.includes("/foundation/") || file.includes("/about/")) continue;
    assert.doesNotMatch(
      await readFile(file, "utf8"),
      /\b(?:document|window|localStorage)\s*\.|<(?:iframe|div|span|section)\b|adapters\/web\//,
      `${file}: shared UI cannot depend on H5 DOM`,
    );
    if (!file.endsWith(".vue")) continue;
    const { descriptor, errors } = parseSfc(await readFile(file, "utf8"), {
      filename: file,
    });
    assert.deepEqual(errors, [], `${file}: valid Vue SFC`);
    for (const platform of nonWebPlatforms) {
      initPreContext(platform);
      const script = preJs(
        [descriptor.script?.content, descriptor.scriptSetup?.content]
          .filter(Boolean)
          .join("\n"),
        file,
      );
      const template = preHtml(descriptor.template?.content || "", file);
      assert.doesNotMatch(
        script,
        /(?:from\s*|import\s*\()\s*['"][^'"]*(?:\.h5(?:[.'"]|\/)|adapters\/web\/)/,
        `${file}: H5-only imports must be removed for ${platform}`,
      );
      assert.doesNotMatch(
        template,
        /<(?:LayoutExperiencePreview|ProductPreview|ProductPdf|iframe)\b/,
        `${file}: H5 preview components must be removed for ${platform}`,
      );
    }
  }
}
for (const file of await walk("src/adapters")) {
  if (!file.endsWith(".ts") || file.includes("/web/") || /\.h5\./.test(file))
    continue;
  for (const platform of nonWebPlatforms) {
    initPreContext(platform);
    assert.doesNotMatch(
      preJs(await readFile(file, "utf8"), file),
      /\b(?:document|window|localStorage)\s*\.|\bnew\s+Blob\s*\(|\bURL\s*\.\s*(?:createObjectURL|revokeObjectURL)\s*\(/,
      `${file}: browser APIs must be removed for ${platform}`,
    );
  }
}
const pkg = JSON.parse(await readFile("package.json", "utf8"));
for (const target of [
  "@dcloudio/uni-app-plus",
  "@dcloudio/uni-h5",
  "@dcloudio/uni-mp-weixin",
])
  assert.equal(pkg.dependencies[target], pkg.dependencies["@dcloudio/uni-app"]);
function checkPages(label, actual, expected) {
  assert.equal(
    new Set(actual).size,
    actual.length,
    `${label}: duplicate page routes`,
  );
  for (const page of requiredSharedPages)
    assert.ok(
      actual.includes(page),
      `${label}: missing required route ${page}; rebuild this output from current source`,
    );
  for (const page of h5OnlyPages)
    assert.ok(!actual.includes(page), `${label}: H5-only route ${page} leaked`);
  assert.deepEqual(
    [...actual].sort(),
    [...expected].sort(),
    `${label}: generated routes must match current platform pages.json; stale output is not current validation`,
  );
}
function checkTabs(label, tabBar, routes) {
  assert.notEqual(
    tabBar?.custom,
    true,
    `${label}: primary navigation must use native tabs`,
  );
  const actual = tabBar?.list?.map(({ pagePath, text }) => ({
    pagePath: pagePath.replace(/^\//, ""),
    text,
  }));
  assert.deepEqual(
    actual,
    requiredTabs,
    `${label}: retain four native primary tabs in order`,
  );
  for (const { pagePath } of actual)
    assert.ok(
      routes.includes(pagePath),
      `${label}: tab route must be registered`,
    );
}
const pagesSource = await readFile("src/pages.json", "utf8");
const platformPages = {};
for (const platform of [...nonWebPlatforms, "h5"]) {
  initPreContext(platform);
  const config = parseJson(pagesSource, true, "src/pages.json");
  platformPages[platform] = config;
  const routes = config.pages.map((page) => page.path);
  for (const page of requiredSharedPages)
    assert.ok(
      routes.includes(page),
      `source ${platform}: required route ${page} must remain registered`,
    );
  checkTabs(`source ${platform}`, config.tabBar, routes);
  for (const page of routes)
    await readFile(path.join("src", `${page}.vue`), "utf8");
}
for (const page of h5OnlyPages)
  assert.ok(
    platformPages.h5.pages.some((entry) => entry.path === page),
    `H5 source: preserve preview route ${page}`,
  );
const mp = JSON.parse(await readFile(path.join(mpOutput, "app.json"), "utf8"));
checkPages(
  `mini-program ${mpOutput}`,
  mp.pages,
  platformPages["mp-weixin"].pages.map((page) => page.path),
);
checkTabs("mini-program", mp.tabBar, mp.pages);
const appConfig = await readFile(
  path.join(appOutput, "app-config-service.js"),
  "utf8",
);
const appConfigJson = appConfig.match(
  /(?:const|let|var)\s+__uniConfig\s*=\s*(\{[^\n]+\});/,
);
const appRoutesJson = appConfig.match(
  /(?:const|let|var)\s+__uniRoutes\s*=\s*(\[[^\n]+?\])\.map\(/,
);
assert.ok(
  appConfigJson && appRoutesJson,
  "App: generated config and routes must be readable without executing bundled code",
);
const app = JSON.parse(appConfigJson[1]);
const appRoutes = JSON.parse(appRoutesJson[1]).map((route) =>
  route.path.replace(/^\//, ""),
);
checkPages(
  `App ${appOutput}`,
  appRoutes,
  platformPages.app.pages.map((page) => page.path),
);
checkTabs("App", app.tabBar, appRoutes);
for (const [label, output, config] of [
  ["mini-program", mpOutput, mp],
  ["App", appOutput, app],
]) {
  for (const tab of config.tabBar.list)
    for (const icon of [tab.iconPath, tab.selectedIconPath]) {
      assert.ok(icon, `${label}: native tab icons must remain packaged`);
      assert.ok(
        (await readFile(path.join(output, icon.replace(/^\//, "")))).length,
        `${label}: tab icon ${icon}`,
      );
    }
  for (const file of await walk(output)) {
    assert.doesNotMatch(
      path.relative(output, file),
      /(?:^|\/)(?:pdfjs|foundation|about)(?:\/|$)|pdf\.worker(?:\.min)?\.mjs/,
      `${label}: H5-only output leaked into ${file}`,
    );
    if (
      !/\.(?:js|css|wxss|wxml)$/.test(file) ||
      /(?:^|\/)(?:__uniapp[^/]*|uni-app-view\.umd)\.js$/.test(file)
    )
      continue;
    assert.doesNotMatch(
      await readFile(file, "utf8"),
      /layout-frame|product-preview|pdf-viewport|pdf\.worker(?:\.min)?\.mjs|pdfjs-dist/,
      `${label}: H5 preview renderer leaked into ${file}`,
    );
  }
}
for (const file of [
  path.join(mpOutput, "app.wxss"),
  path.join(appOutput, "app.css"),
])
  assert.ok(
    (await readFile(file, "utf8")).includes("uicon-iconfont"),
    `${file}: packaged icon font`,
  );
console.log(
  `Shared core/UI and preprocessed adapter boundaries, aligned compiler versions, required routes and source/build agreement (MP ${mp.pages.length}, App ${appRoutes.length}), four native tabs with icons, H5 preview exclusion, and packaged fonts: passed. Outputs: ${mpOutput}; ${appOutput}`,
);
