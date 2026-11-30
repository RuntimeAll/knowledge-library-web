import { defineStore } from "pinia";
import { productLibraryApi } from "../adapters/client/products";
import { readClientSession } from "../adapters/client/session";
import {
  outlineNodeRows,
  outlineDescription,
  productTypeRows,
  newProductFilters,
  type ProductFilters,
  type ProductLookupItem,
  type ProductLookupKind,
  type ProductOption,
  type ProductOutline,
  type ProductPathItem,
} from "../core/product-library";
import { useProductLibraryStore } from "./product-library";

export const useProductLookupStore = defineStore("product-lookup", {
  state: () => ({
    visible: false,
    kind: "outline" as ProductLookupKind,
    token: "",
    filters: newProductFilters(),
    types: [] as ProductOption[],
    outline: null as ProductOutline | null,
    path: [] as ProductPathItem[],
    rows: [] as ProductLookupItem[],
    total: 0,
    pageNum: 1,
    pageSize: 20,
    keyword: "",
    loading: false,
    error: "",
    request: 0,
  }),
  getters: {
    current: (state) => state.path[state.path.length - 1] || null,
    searchable: (state) =>
      state.kind === "kp" || (state.kind === "outline" && !state.outline),
    title: (state) =>
      state.kind === "kp"
        ? "考点"
        : state.kind === "type"
          ? "成品分类"
          : "教材与章节",
  },
  actions: {
    async open(
      kind: ProductLookupKind,
      filters: ProductFilters,
      types: ProductOption[],
    ) {
      this.$patch({
        visible: true,
        kind,
        token: readClientSession()?.token || "",
        filters: { ...filters },
        types,
        outline: null,
        path: [],
        rows: [],
        keyword: "",
        pageNum: 1,
        error: "",
      });
      await this.load();
    },
    close() {
      this.request++;
      this.visible = false;
      this.rows = [];
      this.outline = null;
      this.path = [];
      this.loading = false;
    },
    async load(pageNum = 1) {
      const token = this.token,
        request = ++this.request;
      this.loading = true;
      this.error = "";
      this.rows = [];
      this.pageNum = pageNum;
      this.pageSize = 20;
      try {
        if (!token || token !== readClientSession()?.token) {
          this.close();
          useProductLibraryStore().restoreSession();
          return;
        }
        if (this.kind === "type") {
          let options = this.types;
          for (const part of this.path)
            options =
              options.find((item) => item.value === part.id)?.children || [];
          this.rows = productTypeRows(options, this.path);
          if (!this.path.length)
            this.rows.unshift({ id: "", label: "不限成品分类" });
          this.total = this.rows.length;
          this.pageSize = Math.max(20, this.total);
        } else if (this.kind === "outline" && this.outline) {
          this.rows = outlineNodeRows(this.outline, this.path);
          this.total = this.rows.length;
          this.pageSize = Math.max(20, this.total);
        } else if (this.kind === "outline") {
          const page = await productLibraryApi.outlines(
            this.filters,
            this.keyword,
            pageNum,
          );
          if (!this.valid(token, request)) return;
          const library = useProductLibraryStore();
          if (!library.optionsLoaded) await library.loadOptions();
          if (!this.valid(token, request)) return;
          this.rows = page.rows.map((item) => ({
            id: item.id,
            label: item.title,
            detail: outlineDescription(item, library.options),
            hasChildren: true,
            path: [{ id: item.id, label: item.title }],
          }));
          this.total = page.total;
        } else {
          const page = await productLibraryApi.knowledgePoints(
            this.filters,
            this.current?.id || "0",
            this.keyword,
            pageNum,
          );
          if (!this.valid(token, request)) return;
          this.rows = page.rows;
          this.total = page.total;
          this.pageNum = page.pageNum;
          this.pageSize = page.pageSize;
        }
      } catch (error) {
        if (useProductLibraryStore().rejectSession(error, token)) {
          this.close();
          return;
        }
        if (this.valid(token, request))
          this.error =
            error instanceof Error
              ? error.message
              : "层级内容暂时无法读取，请重试。";
      } finally {
        if (request === this.request) this.loading = false;
      }
    },
    valid(token: string, request: number) {
      if (token !== this.token || request !== this.request) return false;
      if (token !== readClientSession()?.token) {
        this.close();
        return false;
      }
      return this.visible && request === this.request;
    },
    async enter(item: ProductLookupItem) {
      if (this.loading) return;
      this.keyword = "";
      if (this.kind === "outline" && !this.outline) {
        const token = this.token,
          request = ++this.request;
        this.loading = true;
        this.error = "";
        try {
          const outline = await productLibraryApi.outline(item.id);
          if (!this.valid(token, request)) return;
          this.outline = outline;
        } catch (error) {
          if (useProductLibraryStore().rejectSession(error, token))
            this.close();
          else if (this.valid(token, request))
            this.error =
              error instanceof Error ? error.message : "章节暂不可读取";
          return;
        } finally {
          if (request === this.request) this.loading = false;
        }
      }
      this.path = item.path || [
        ...this.path,
        { id: item.id, label: item.label },
      ];
      await this.load();
    },
    async back(index: number) {
      this.path = this.path.slice(0, index + 1);
      if (!this.path.length) this.outline = null;
      this.keyword = "";
      await this.load();
    },
    async search(keyword: string) {
      this.keyword = keyword.trim();
      if (this.kind === "kp" && this.keyword) this.path = [];
      await this.load(1);
    },
  },
});
