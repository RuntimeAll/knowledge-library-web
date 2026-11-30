<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { clientTasksApi } from "../../../adapters/client/tasks";
import { layoutExperienceApi } from "../../../adapters/client/layout-experience";
import { readClientSession } from "../../../adapters/client/session";
import { isTaskCenterSessionError } from "../../../adapters/platform/task-center-navigation";
import type { ClientTemplateOption } from "../../../core/client-task";
import {
  layoutExperienceSummary,
  type LayoutExperienceVersion,
} from "../../../core/layout-experience";
// #ifdef H5
import LayoutExperiencePreview from "../../../adapters/platform/LayoutExperiencePreview.h5.vue";
// #endif
const props = withDefaults(
  defineProps<{
    modelValue: string | null;
    taskType: string;
    exerciseTypeCode: string;
    disabled?: boolean;
    active?: boolean;
    readOnly?: boolean;
    browseAll?: boolean;
  }>(),
  { disabled: false, active: true, readOnly: false, browseAll: false },
);
const emit = defineEmits<{
  "update:modelValue": [value: string | null];
  "session-expired": [error: unknown];
}>();
const options = ref<ClientTemplateOption[]>([]),
  loading = ref(false),
  error = ref("");
const open = ref(false),
  previewId = ref(""),
  version = ref<LayoutExperienceVersion | null>(null),
  detailError = ref(""),
  reading = ref(false);
const images = ref<{ url: string; name: string }[]>([]);
let listGeneration = 0,
  detailGeneration = 0;
const selected = computed(() =>
  options.value.find((option) => option.id === props.modelValue),
);
const chosen = computed(() =>
  options.value.find((option) => option.id === previewId.value),
);
async function load() {
  if (!props.active || (props.taskType === "INTAKE" && !props.browseAll))
    return;
  const generation = ++listGeneration,
    token = readClientSession()?.token;
  loading.value = true;
  error.value = "";
  try {
    const rows = props.browseAll
      ? await layoutExperienceApi.options()
      : await clientTasksApi.templates(props.taskType, props.exerciseTypeCode);
    if (generation === listGeneration && token === readClientSession()?.token)
      options.value = rows;
  } catch (e) {
    if (generation === listGeneration) {
      if (isTaskCenterSessionError(e)) emit("session-expired", e);
      error.value = e instanceof Error ? e.message : "资料模板暂时无法读取";
    }
  } finally {
    if (generation === listGeneration) loading.value = false;
  }
}
function close() {
  open.value = false;
  detailGeneration++;
  reading.value = false;
  version.value = null;
  images.value = [];
}
async function preview(id: string) {
  previewId.value = id;
  version.value = null;
  images.value = [];
  detailError.value = "";
  const generation = ++detailGeneration,
    token = readClientSession()?.token;
  reading.value = true;
  try {
    const value = await layoutExperienceApi.version(id);
    if (generation !== detailGeneration || token !== readClientSession()?.token)
      return;
    version.value = value;
    const assets = (value.assets || [])
      .filter(
        (a) =>
          a.mimeType?.startsWith("image/") &&
          /PREVIEW|SAMPLE|COVER/i.test(a.assetRole || a.resourceKey),
      )
      .slice(0, 4);
    const results = await Promise.allSettled(
      assets.map(async (asset) => ({
        name: asset.resourceKey,
        ...(await layoutExperienceApi.previewAsset(asset.assetId)),
      })),
    );
    if (generation !== detailGeneration || token !== readClientSession()?.token)
      return;
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") {
      if (isTaskCenterSessionError(failed.reason))
        emit("session-expired", failed.reason);
      else detailError.value = "附带预览图片暂时无法读取，可先核对版式结构。";
    }
    images.value = results.flatMap((result) =>
      result.status === "fulfilled" &&
      result.value.contentType.startsWith("image/")
        ? [{ url: result.value.url, name: result.value.name }]
        : [],
    );
  } catch (e) {
    if (generation === detailGeneration) {
      if (isTaskCenterSessionError(e)) emit("session-expired", e);
      detailError.value =
        e instanceof Error ? e.message : "这个版本暂时无法预览";
    }
  } finally {
    if (generation === detailGeneration) reading.value = false;
  }
}
function show() {
  if (props.disabled) return;
  open.value = true;
  if (props.readOnly) void load();
  if (selected.value) void preview(selected.value.id);
}
function apply() {
  if (!chosen.value || !version.value || props.disabled || props.readOnly)
    return;
  emit("update:modelValue", chosen.value.id);
  close();
}
watch(
  [() => props.taskType, () => props.exerciseTypeCode, () => props.active],
  () => {
    close();
    options.value = [];
    listGeneration++;
    loading.value = false;
    if (props.active && !props.readOnly) void load();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  close();
  listGeneration++;
});
defineExpose({ show, close });
</script>
<template>
  <view class="layout-picker" :class="{ 'layout-browser': readOnly }">
    <template v-if="!readOnly">
      <view class="client-row"
        ><text class="client-label layout-label"
          >资料模板 <text class="layout-optional">选填</text></text
        ><button
          class="client-action"
          :disabled="disabled || loading"
          @click="show"
        >
          预览与选择
        </button></view
      >
      <text class="client-hint">{{
        selected
          ? `${selected.name} · v${selected.versionNo}`
          : modelValue
            ? "已选版本不在当前适用列表，可重新选择或清除"
            : "由制作端按这次要求安排排版"
      }}</text>
      <button
        v-if="modelValue"
        class="layout-clear"
        :disabled="disabled"
        @click="emit('update:modelValue', null)"
      >
        清除已选版式
      </button>
      <text v-if="loading" class="client-hint">正在读取适用的已发布经验……</text>
      <view v-else-if="error"
        ><text class="client-hint">{{ error }}；可不指定版式继续。</text
        ><button class="layout-clear" :disabled="disabled" @click="load">
          重新读取
        </button></view
      >
      <text v-else-if="!options.length" class="client-hint"
        >当前没有适用的已发布经验，可以直接继续。</text
      >
    </template>
    <up-popup :show="open" mode="bottom" :round="22" @close="close">
      <view class="layout-sheet"
        ><view class="client-row"
          ><text class="client-title">{{
            readOnly ? "已发布资料模板" : "选择资料模板"
          }}</text
          ><button class="client-action" @click="close">关闭</button></view
        >
        <scroll-view scroll-y class="layout-scroll">
          <text v-if="loading" class="client-hint">正在读取已发布经验……</text>
          <text v-else-if="!options.length" class="client-hint">{{
            error ||
            (browseAll ? "当前没有已发布经验" : "当前没有适用的已发布经验")
          }}</text>
          <button v-if="error" class="layout-clear" @click="load">
            重新读取
          </button>
          <view class="layout-options"
            ><button
              v-for="option in options"
              :key="option.id"
              class="layout-option"
              :class="{ chosen: option.id === previewId }"
              @click="preview(option.id)"
            >
              <text>{{ option.name }}</text
              ><text
                >v{{ option.versionNo
                }}{{ option.id === modelValue ? " · 已选" : "" }}</text
              >
            </button></view
          >
          <text v-if="reading" class="client-hint">正在读取这个经验版本……</text
          ><text v-if="detailError" class="client-error">{{
            detailError
          }}</text>
          <template v-if="version"
            ><text class="client-title layout-detail-title"
              >{{ version.name }} · v{{ version.versionNo }}</text
            ><text class="client-hint">{{
              layoutExperienceSummary(version)
            }}</text>
            <text class="client-hint layout-preview-note"
              >已发布版式结构预览，变量位置在制作时填入本次内容。</text
            >
            <!-- #ifdef H5 --><LayoutExperiencePreview
              v-if="version.definition?.html"
              :version="version"
            /><!-- #endif -->
            <view v-if="!version.definition?.html" class="layout-parameters"
              ><text>此版本未附 HTML 预览，以下为真实排版参数。</text
              ><text
                >字号：{{
                  version.definition?.page?.fontSizePt ?? "未指定"
                }}
                pt</text
              ><text
                >行距：{{
                  version.definition?.page?.lineHeight ?? "未指定"
                }}</text
              ><text
                >题间距：{{
                  version.definition?.page?.questionGapMm ?? "未指定"
                }}
                mm</text
              ></view
            >
            <!-- #ifndef H5 --><text class="client-hint"
              >当前平台可核对排版参数；完整结构预览请在 Web 打开。</text
            ><!-- #endif -->
            <image
              v-for="asset in images"
              :key="asset.url"
              class="layout-asset"
              :src="asset.url"
              :alt="asset.name"
              mode="widthFix"
            />
            <text v-if="version.changeNote" class="client-hint">{{
              version.changeNote
            }}</text>
          </template>
        </scroll-view>
        <button
          v-if="!readOnly"
          class="layout-apply"
          :disabled="disabled || !version || reading"
          @click="apply"
        >
          使用这个版式
        </button>
      </view>
    </up-popup>
  </view>
</template>
<style scoped>
.layout-label {
  margin: 0;
}
.layout-picker.layout-browser {
  margin: 0;
  padding: 0;
  border: 0;
}
.layout-optional {
  font-size: 11px;
  font-weight: 400;
  color: #a69bb9;
  margin-left: 4px;
}
.layout-picker {
  margin-top: 22px;
  border-top: 1px solid #f0edf5;
  padding-top: 18px;
}
.layout-clear {
  display: inline-block;
  background: none;
  color: #9988b8;
  padding: 8px 0;
  font-size: 11px;
  line-height: 1.5;
  margin: 0;
}
.layout-clear::after,
.layout-option::after,
.layout-apply::after {
  border: 0;
}
.layout-sheet {
  padding: 20px 20px calc(20px + env(safe-area-inset-bottom));
  max-width: 720px;
  margin: auto;
  box-sizing: border-box;
}
.layout-scroll {
  max-height: 65vh;
  margin: 16px 0;
}
.layout-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.layout-option {
  border: 1px solid #e8e1f3;
  background: #faf8fd;
  border-radius: 12px;
  color: #8f829f;
  font-size: 12px;
  line-height: 1.5;
  margin: 0;
  padding: 10px 12px;
  text-align: left;
  min-width: 120px;
}
.layout-option > text {
  display: block;
}
.layout-option > text + text {
  font-size: 10px;
  margin-top: 5px;
}
.layout-option.chosen {
  background: #eee8fa;
  border-color: #aa97d7;
  color: #7961b1;
}
.layout-detail-title {
  font-size: 14px;
}
.layout-preview-note {
  margin-bottom: 10px;
}
.layout-parameters {
  border: 1px solid #eee8f5;
  border-radius: 14px;
  padding: 18px;
  color: #8c829d;
  font-size: 12px;
  line-height: 1.8;
}
.layout-parameters > text {
  display: block;
}
.layout-asset {
  display: block;
  width: 100%;
  margin-top: 12px;
  border-radius: 10px;
}
.layout-apply {
  background: #7963c9;
  color: white;
  border-radius: 14px;
  font-size: 15px;
  line-height: 48px;
}
.layout-apply[disabled] {
  opacity: 0.45;
}
</style>
