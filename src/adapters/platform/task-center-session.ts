import { ref } from "vue";
import { readClientSession } from "../client/session";
import {
  ensureTaskCenterPage,
  isTaskCenterSessionError,
  rememberTaskCenterReturn,
} from "./task-center-navigation";
export function useTaskCenterSession(
  route: () => string,
  owner: () => string,
  stop?: () => void,
) {
  const sessionExpired = ref(!readClientSession());
  const sessionOwner = ref(readClientSession()?.identity.username || owner());
  function enterSession() {
    const session = readClientSession();
    if (session) sessionOwner.value = session.identity.username;
    else rememberTaskCenterReturn(route(), sessionOwner.value || owner());
    sessionExpired.value = !session;
    return ensureTaskCenterPage(route());
  }
  function sessionError(error: unknown): boolean {
    if (!isTaskCenterSessionError(error)) return false;
    rememberTaskCenterReturn(route(), sessionOwner.value || owner());
    sessionExpired.value = true;
    stop?.();
    return true;
  }
  return { sessionExpired, sessionOwner, enterSession, sessionError };
}
