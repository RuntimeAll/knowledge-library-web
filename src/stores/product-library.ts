import { defineStore } from "pinia";
import { productLibraryApi } from "../adapters/client/products";
import {
  clearClientSession,
  readClientSession,
} from "../adapters/client/session";
import { ClientApiError } from "../adapters/client/http";
import {
  newProductFilters,
  type ProductDetail,
  type ProductFilterOptions,
  type ProductFilters,
  type ProductSummary,
} from "../core/product-library";
import { preferenceFilters } from "../core/client-preferences";
import { useClientPreferencesStore } from "./client-preferences";
function message(error: unknown): string {
  if (error instanceof ClientApiError && error.code === "403")
    return "当前账号没有成品库访问权限，请联系管理员。";
  return error instanceof Error
    ? error.message
    : "成品暂时无法读取，请稍后重试。";
}
export const useProductLibraryStore = defineStore("product-library", {
  state: () => ({
    token: "",
    sessionRequired: false,
    rows: [] as ProductSummary[],
    total: 0,
    pageNum: 1,
    pageSize: 20,
    filters: newProductFilters(),
    filtersInitialized: false,
    usingPreferences: true,
    preferenceVersion: "",
    initializing: false,
    initializeRequest: 0,
    loading: false,
    error: "",
    listRequest: 0,
    detail: null as ProductDetail | null,
    detailLoading: false,
    detailError: "",
    detailRequest: 0,
    options: {
      grades: [],
      terms: [],
      textbookVersions: [],
      resourceTypes: [],
    } as ProductFilterOptions,
    optionError: "",
    optionsLoaded: false,
  }),
  actions: {
    restoreSession() {
      const token = readClientSession()?.token || "";
      if (token === this.token) {
        if (!token) this.requireLogin();
        return;
      }
      this.token = token;
      this.sessionRequired = !token;
      this.rows = [];
      this.total = 0;
      this.pageNum = 1;
      this.pageSize = 20;
      this.filters = newProductFilters();
      this.filtersInitialized = false;
      this.usingPreferences = true;
      this.preferenceVersion = "";
      this.initializing = false;
      this.initializeRequest++;
      this.detail = null;
      this.error = "";
      this.detailError = "";
      this.loading = false;
      this.detailLoading = false;
      this.options = {
        grades: [],
        terms: [],
        textbookVersions: [],
        resourceTypes: [],
      };
      this.optionError = "";
      this.optionsLoaded = false;
      this.listRequest++;
      this.detailRequest++;
      if (!token) this.requireLogin();
    },
    requireLogin() {
      this.sessionRequired = true;
      this.rows = [];
      this.total = 0;
      this.detail = null;
      this.error = "登录已失效或尚未登录，请登录后查看成品库。";
      this.detailError = this.error;
      this.loading = false;
      this.detailLoading = false;
    },
    rejectSession(error: unknown, token: string) {
      if (!(error instanceof ClientApiError) || error.code !== "401")
        return false;
      if (token && token === readClientSession()?.token) clearClientSession();
      this.restoreSession();
      return this.sessionRequired;
    },
    sameSession(token: string) {
      if (token && token === readClientSession()?.token) return true;
      this.restoreSession();
      return false;
    },
    async open(reset = false) {
      this.restoreSession();
      if (this.sessionRequired) return;
      const preferences = useClientPreferencesStore();
      preferences.restoreSession();
      if (
        this.filtersInitialized &&
        !reset &&
        preferences.loaded &&
        this.preferenceVersion === preferences.value.rowVersion
      )
        return this.loadPage();
      const token = this.token,
        request = ++this.initializeRequest;
      this.initializing = true;
      this.error = "";
      const loaded = await preferences.load(reset);
      if (!this.sameSession(token) || request !== this.initializeRequest)
        return;
      this.initializing = false;
      if (!loaded) {
        this.error = preferences.error || "个人偏好读取失败，请重试后查询。";
        return;
      }
      this.filters = preferenceFilters(
        preferences.value,
        this.filtersInitialized && !reset ? this.filters : undefined,
      );
      this.filtersInitialized = true;
      this.usingPreferences = true;
      this.preferenceVersion = preferences.value.rowVersion;
      this.pageNum = 1;
      return this.loadPage();
    },
    async loadPage(filters?: ProductFilters, pageNum?: number) {
      this.restoreSession();
      if (this.sessionRequired) return;
      const token = this.token;
      const request = ++this.listRequest;
      if (filters) {
        this.filtersInitialized = true;
        this.usingPreferences = false;
        this.initializeRequest++;
        this.initializing = false;
      }
      this.filters = { ...(filters || this.filters) };
      this.pageNum = pageNum || this.pageNum;
      this.error = "";
      this.loading = true;
      try {
        const page = await productLibraryApi.list(
          this.filters,
          this.pageNum,
          this.pageSize,
        );
        if (!this.sameSession(token) || request !== this.listRequest) return;
        this.rows = page.rows;
        this.total = page.total;
        this.pageNum = page.pageNum;
        this.pageSize = page.pageSize;
      } catch (error) {
        if (this.rejectSession(error, token)) return;
        if (this.sameSession(token) && request === this.listRequest) {
          this.rows = [];
          this.total = 0;
          this.error = message(error);
        }
      } finally {
        if (request === this.listRequest) this.loading = false;
      }
    },
    async loadDetail(id: string) {
      this.restoreSession();
      if (this.sessionRequired) return;
      const token = this.token;
      const request = ++this.detailRequest;
      this.detail = null;
      this.detailError = "";
      this.detailLoading = true;
      try {
        const detail = await productLibraryApi.detail(id);
        if (this.sameSession(token) && request === this.detailRequest)
          this.detail = detail;
      } catch (error) {
        if (this.rejectSession(error, token)) return;
        if (this.sameSession(token) && request === this.detailRequest)
          this.detailError = message(error);
      } finally {
        if (request === this.detailRequest) this.detailLoading = false;
      }
    },
    async loadOptions() {
      this.restoreSession();
      if (this.sessionRequired) return;
      if (this.optionsLoaded) return;
      const token = this.token;
      try {
        const options = await productLibraryApi.filterOptions();
        if (this.sameSession(token)) {
          this.options = options;
          this.optionsLoaded = true;
          this.optionError = "";
        }
      } catch (error) {
        if (this.rejectSession(error, token)) return;
        if (this.sameSession(token))
          this.optionError = "筛选选项暂不可读取，请重试。";
      }
    },
    stopDetail() {
      this.detailRequest++;
      this.detailLoading = false;
    },
    stopList() {
      this.listRequest++;
      this.initializeRequest++;
      this.loading = false;
      this.initializing = false;
    },
  },
});
