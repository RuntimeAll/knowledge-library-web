import { taskCenterEnabled } from "../../core/task-center";
import { clientApiBase, ClientApiError } from "../client/http";
import { readClientSession } from "../client/session";
import { ensureSession } from "./auth";
const home = "/pages/index/index";
function returnKey() {
  return `knowledge-library:task-center:return:v1:${clientApiBase()}`;
}
function trustedReturn(route: string): string {
  const path = route.startsWith("/") ? route : `/${route}`;
  if (
    /^\/pages\/(?:index|records|history|mine|library)\/index$/.test(path) ||
    /^\/pages\/configure\/index(?:\?draft=[A-Za-z0-9_-]+)?$/.test(path) ||
    /^\/pages\/task-center\/(?:index|compose|conversation)$/.test(path) ||
    /^\/pages\/task-center\/task\?id=[A-Za-z0-9_-]+(?:&result=[A-Za-z0-9_-]+)?$/.test(
      path,
    ) ||
    /^\/pages\/task-center\/conversation\?id=[A-Za-z0-9_-]+$/.test(path) ||
    /^\/pages\/task-center\/compose\?task=[A-Za-z0-9_-]+&action=(?:rework|reassign)$/.test(
      path,
    )
  )
    return path;
  return home;
}
export function rememberTaskCenterReturn(route: string, owner: string): void {
  if (owner)
    uni.setStorageSync(returnKey(), { owner, route: trustedReturn(route) });
}
export function taskCenterLoginDestination(owner: string): string {
  const saved = uni.getStorageSync(returnKey()) as
    | { owner?: string; route?: string }
    | undefined;
  uni.removeStorageSync(returnKey());
  return saved?.owner === owner && saved.route
    ? trustedReturn(saved.route)
    : home;
}
export function openTaskCenterLogin(route: string, owner: string): void {
  rememberTaskCenterReturn(route, owner);
  uni.reLaunch({ url: "/pages/login/index" });
}
export function isTaskCenterSessionError(error: unknown): boolean {
  return error instanceof ClientApiError && error.code === "401";
}
export function ensureTaskCenterPage(route: string): boolean {
  if (!taskCenterEnabled()) {
    uni.switchTab({ url: "/pages/index/index" });
    return false;
  }
  const path = trustedReturn(route);
  if (!readClientSession()) {
    const saved = uni.getStorageSync(returnKey()) as
      | { owner?: string }
      | undefined;
    if (saved?.owner) rememberTaskCenterReturn(path, saved.owner);
  }
  return ensureSession(path.replace(/^\//, "").split("?")[0]);
}
