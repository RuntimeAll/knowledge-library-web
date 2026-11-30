import { createRouter, createWebHashHistory, type RouteLocationNormalized } from "vue-router";
import Workspace from "./views/Workspace.vue";
import TaskDetail from "./views/TaskDetail.vue";
import Library from "./views/Library.vue";
import Product from "./views/Product.vue";
import Mine from "./views/Mine.vue";
import Templates from "./views/Templates.vue";
import Records from "./views/Records.vue";
import Legacy from "./views/Legacy.vue";
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", name: "workspace", component: Workspace, alias: ["/pages/index/index", "/pages/task-center/index", "/pages/task-center/compose", "/pages/task-center/conversation", "/pages/configure/index", "/pages/login/index"] },
    { path: "/draft/:id", name: "draft", component: Workspace },
    { path: "/task/:id", name: "task", component: TaskDetail },
    { path: "/library", name: "library", component: Library, alias: "/pages/library/index" },
    { path: "/products/:id", name: "product", component: Product },
    { path: "/mine", name: "mine", component: Mine, alias: ["/pages/mine/index", "/pages/settings/index", "/pages/tools/index"] },
    { path: "/templates", name: "templates", component: Templates, alias: ["/pages/templates/index", "/pages/template-preview/index"] },
    { path: "/records", name: "records", component: Records, alias: ["/pages/records/index", "/pages/history/index"] },
    { path: "/:pathMatch(.*)*", name: "legacy", component: Legacy },
  ],
  scrollBehavior: () => ({ top: 0 }),
});
router.beforeEach(to => legacyRedirect(to));
function legacyRedirect(to: RouteLocationNormalized) {
  const id = typeof to.query.id === "string" ? to.query.id : "";
  if (!id) return;
  switch (to.path) {
    case "/pages/task-center/conversation": return { name: "draft", params: { id }, query: to.query };
    case "/pages/task-center/task": return { name: "task", params: { id }, query: to.query };
    case "/pages/product-detail/index": return { name: "product", params: { id }, query: to.query };
  }
}

