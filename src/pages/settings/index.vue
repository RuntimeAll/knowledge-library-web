<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { onShow, onHide } from "@dcloudio/uni-app";
import KbPage from "../../components/ui/KbPage.vue";
import KbButton from "../../components/ui/KbButton.vue";
import KbSelect from "../../components/ui/KbSelect.vue";
import { useClientPreferencesStore } from "../../stores/client-preferences";
import { useProductLibraryStore } from "../../stores/product-library";
import { emptyPreferences } from "../../core/client-preferences";
import {
  productSubjects,
  type ProductOption,
} from "../../core/product-library";
import { ensureSession } from "../../adapters/platform/auth";
import { readClientSession } from "../../adapters/client/session";
const preferences = useClientPreferencesStore(),
  library = useProductLibraryStore();
const draft = ref(emptyPreferences()),
  saved = ref("");
const selects = ref<InstanceType<typeof KbSelect>[]>([]);
let active = false;
const fields = computed(() => [
  { key: "subject" as const, label: "默认学科", options: productSubjects },
  {
    key: "textbookVersion" as const,
    label: "默认教材版本",
    options: library.options.textbookVersions,
  },
  { key: "grade" as const, label: "默认年级", options: library.options.grades },
  { key: "term" as const, label: "默认学期", options: library.options.terms },
]);
async function load(force = false) {
  preferences.restoreSession();
  if (!ensureSession("pages/settings/index")) return;
  const token = readClientSession()?.token;
  saved.value = "";
  const [loaded] = await Promise.all([
    preferences.load(force),
    library.loadOptions(),
  ]);
  if (!active || token !== readClientSession()?.token) {
    ensureSession("pages/settings/index");
    return;
  }
  if (loaded) draft.value = { ...preferences.value };
}
onShow(() => {
  active = true;
  void load();
});
onHide(() => {
  active = false;
  closeSelects();
});
function closeSelects() {
  selects.value.forEach((select) => select.close());
}
watch(() => preferences.token, closeSelects);
function choices(options: ProductOption[]) {
  return [{ value: "", label: "不限" }, ...options];
}
function pick(
  key: "subject" | "textbookVersion" | "grade" | "term",
  value: string,
) {
  draft.value[key] = value || null;
  saved.value = "";
}
async function save() {
  if (preferences.saving) return;
  saved.value = "";
  if (await preferences.save(draft.value)) {
    draft.value = { ...preferences.value };
    saved.value = "个人偏好已保存，并已应用到成品库筛选。";
  } else ensureSession("pages/settings/index");
}
</script>
<template>
  <KbPage title="个人偏好" subtitle="常用范围，少选几次" backable>
    <text class="preference-description"
      >保存后自动应用到成品库筛选。临时筛选不会修改这里。</text
    >
    <view v-if="preferences.loading" class="client-empty"
      >正在读取个人偏好…</view
    >
    <view v-if="preferences.error" class="client-card"
      ><text class="client-error">{{ preferences.error }}</text
      ><button class="client-action" @click="load(true)">重新读取</button></view
    >
    <view v-if="preferences.loaded" class="client-card">
      <view v-for="field in fields" :key="field.key" class="preference-row">
        <text>{{ field.label }}</text>
        <KbSelect
          ref="selects"
          class="preference-select"
          :model-value="draft[field.key] || ''"
          :disabled="preferences.saving || preferences.loading"
          :options="choices(field.options)"
          :control-label="field.label"
          placeholder="不限"
          @update:model-value="pick(field.key, $event)"
        />
      </view>
      <view v-if="library.optionError"
        ><text class="client-error">{{ library.optionError }}</text
        ><button class="client-action" @click="library.loadOptions()">
          重试选项
        </button></view
      >
      <view class="preference-save"
        ><KbButton
          label="保存个人偏好"
          :loading="preferences.saving"
          @click="save"
      /></view>
      <text v-if="saved" class="preference-saved" role="status">{{
        saved
      }}</text>
    </view>
    <text class="preference-description"
      >选择“不限”即可取消对应默认条件。更换账号会读取该账号自己的偏好。</text
    >
  </KbPage>
</template>
<style scoped>
.preference-description {
  display: block;
  font-size: 12px;
  color: #a297b4;
  line-height: 1.9;
  margin: 0 4px 18px;
}
.preference-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  padding: 9px 0;
  border-bottom: 1px solid #f0edf6;
  font-size: 14px;
  color: #777087;
}
.preference-select {
  width: 180px;
  max-width: 58%;
}
.preference-save {
  margin-top: 24px;
}
.preference-saved {
  display: block;
  color: #72a590;
  font-size: 12px;
  line-height: 1.8;
  margin-top: 16px;
}
</style>
