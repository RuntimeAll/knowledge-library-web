import { defineStore } from "pinia";
import { clientPreferencesApi } from "../adapters/client/preferences";
import {
  clearClientSession,
  readClientSession,
} from "../adapters/client/session";
import { ClientApiError } from "../adapters/client/http";
import {
  emptyPreferences,
  type ClientPreferences,
} from "../core/client-preferences";
export const useClientPreferencesStore = defineStore("client-preferences", {
  state: () => ({
    token: "",
    value: emptyPreferences(),
    loaded: false,
    loading: false,
    saving: false,
    error: "",
    request: 0,
  }),
  actions: {
    restoreSession() {
      const token = readClientSession()?.token || "";
      if (token === this.token) return;
      this.$patch({
        token,
        value: emptyPreferences(),
        loaded: false,
        loading: false,
        saving: false,
        error: "",
        request: this.request + 1,
      });
    },
    async load(force = false): Promise<boolean> {
      this.restoreSession();
      if (this.loaded && !force) return true;
      return this.perform();
    },
    async save(value: ClientPreferences): Promise<boolean> {
      this.restoreSession();
      return this.perform(value);
    },
    async perform(input?: ClientPreferences): Promise<boolean> {
      const token = this.token,
        request = ++this.request;
      if (!token) {
        this.error = "请登录后读取个人偏好。";
        return false;
      }
      this.error = "";
      this.loading = !input;
      this.saving = !!input;
      try {
        const value = await (input
          ? clientPreferencesApi.save(input)
          : clientPreferencesApi.get());
        if (token !== readClientSession()?.token || request !== this.request) {
          this.restoreSession();
          return false;
        }
        this.value = value;
        this.loaded = true;
        return true;
      } catch (error) {
        if (token !== readClientSession()?.token || request !== this.request) {
          this.restoreSession();
          return false;
        }
        if (error instanceof ClientApiError && error.code === "401") {
          clearClientSession();
          this.restoreSession();
        }
        this.error =
          error instanceof ClientApiError && error.code === "409"
            ? "偏好已在其他页面更新，请重新读取后再保存。"
            : error instanceof Error
              ? error.message
              : "个人偏好暂时无法读取，请重试。";
        return false;
      } finally {
        if (request === this.request) {
          this.loading = false;
          this.saving = false;
        }
      }
    },
  },
});
