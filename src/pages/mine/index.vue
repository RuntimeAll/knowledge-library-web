<script setup lang="ts">
import { ref } from "vue";
import KbPage from "../../components/ui/KbPage.vue";
import KbButton from "../../components/ui/KbButton.vue";
import { useClientTasksStore } from "../../stores/client-tasks";
import { go, notify } from "../../adapters/platform/navigation";
import {
  mineSettings,
  mineTools,
  mineProfile,
  mineRecordEntries,
  type MineEntry,
} from "../../core/mine-entries";
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import { ensureSession } from "../../adapters/platform/auth";
import { activateMineEntry as open } from "../../adapters/platform/mine";
import { taskCenterEnabled } from "../../core/task-center";
import { useTaskCenterStore } from "../../stores/task-center";
import { useTaskCenterSession } from "../../adapters/platform/task-center-session";
import TaskCenterSessionNotice from "../../components/business/task-center/TaskCenterSessionNotice.vue";
import TaskLayoutPicker from "../../components/business/client/TaskLayoutPicker.vue";
const client = useClientTasksStore();
const center = useTaskCenterStore(),
  useTaskCenter = taskCenterEnabled(),
  active = ref(false);
const layoutBrowser = ref<{ show: () => void; close: () => void }>();
const { sessionExpired, sessionOwner, enterSession, sessionError } =
  useTaskCenterSession(
    () => "/pages/mine/index",
    () => center.owner,
    () => layoutBrowser.value?.close(),
  );
onShow(() => {
  client.restoreSession();
  active.value = useTaskCenter
    ? enterSession()
    : ensureSession("pages/mine/index");
  if (active.value && useTaskCenter) center.syncSession();
});
onHide(() => {
  active.value = false;
});
onUnload(() => {
  active.value = false;
});
function logout() {
  client.logout();
  if (useTaskCenter) center.syncSession();
  uni.reLaunch({ url: "/pages/login/index" });
}
function restore() {
  if (useTaskCenter) {
    center.syncSession();
    const draft = center.sourceDraft?.draftId || center.activeDraftId;
    go(
      draft
        ? `/pages/configure/index?draft=${encodeURIComponent(draft)}`
        : "/pages/configure/index",
    );
    return;
  }
  client.restoreDraft();
  notify("本机草稿已恢复");
  go("/pages/configure/index");
}
function activate(entry: MineEntry) {
  if (useTaskCenter && ["completed", "pending", "records"].includes(entry.id)) {
    center.stateFilter =
      entry.id === "completed"
        ? "COMPLETED"
        : entry.id === "pending"
          ? "PENDING"
          : "";
    center.pageNum = 1;
    go("/pages/records/index");
  } else if (useTaskCenter && entry.id === "templates")
    layoutBrowser.value?.show();
  else open(entry);
}
</script>
<template>
  <KbPage title="我的" eyebrow="让每一次准备，都有积累" :compact="useTaskCenter"
    ><TaskCenterSessionNotice
      v-if="useTaskCenter && sessionExpired"
      route="/pages/mine/index"
      :owner="sessionOwner" />
    <template v-else
      ><view class="profile client-card"
        ><view class="avatar"
          ><up-icon name="account" size="30" color="#8e82d0" /></view
        ><view
          ><text class="client-title">{{
            client.identity?.displayName || "未登录"
          }}</text
          ><text class="client-hint">{{
            client.identity?.username
          }}</text></view
        ><button class="profile-edit" @click="activate(mineProfile)">
          编辑 · 待办
        </button>
      </view>
      <view class="mine-records"
        ><button
          v-for="entry in mineRecordEntries"
          :key="entry.id"
          @click="activate(entry)"
        >
          <up-icon :name="entry.icon" size="22" color="#aa97c8" /><text>{{
            entry.label
          }}</text
          ><text class="entry-state">{{
            useTaskCenter || entry.path ? "查看" : "待办"
          }}</text>
        </button></view
      >
      <text class="mine-heading">常用设置</text
      ><view class="client-card"
        ><view
          v-for="entry in mineSettings"
          :key="entry.id"
          class="menu-row"
          @click="activate(entry)"
          ><view
            ><text>{{ entry.label }}</text
            ><text v-if="entry.id === 'preferences'" class="entry-note"
              >常用学科、教材与查询范围</text
            ></view
          ><text class="entry-state">{{
            entry.path ? "›" : "待办 ›"
          }}</text></view
        ><view class="menu-row" @click="restore"
          ><text>恢复本机草稿</text
          ><up-icon name="arrow-right" size="12" color="#aaa" /></view></view
      ><text class="mine-heading">工具</text
      ><view class="mine-tools"
        ><button
          v-for="entry in mineTools"
          :key="entry.id"
          @click="activate(entry)"
        >
          <up-icon :name="entry.icon" size="24" color="#ab9aca" /><text>{{
            entry.label
          }}</text
          ><text class="entry-state">{{ entry.path ? "可用" : "待办" }}</text>
        </button></view
      ><KbButton label="退出登录" secondary @click="logout" /><text
        class="client-hint note"
        >已发布任务会继续处理，下次登录可在记录中查看。</text
      ><TaskLayoutPicker
        v-if="useTaskCenter"
        ref="layoutBrowser"
        :model-value="null"
        task-type=""
        exercise-type-code=""
        :active="active"
        read-only
        browse-all
        @session-expired="sessionError" /></template
  ></KbPage>
</template>
<style scoped>
.profile {
  display: flex;
  gap: 16px;
  align-items: center;
  background: linear-gradient(120deg, #eeebff, #f7f2fc);
  padding: 22px 20px;
}
.avatar {
  padding: 15px;
  border-radius: 18px;
  background: #fff9;
}
.menu-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 21px 0;
  border-bottom: 1px solid #f3eff7;
  font-size: 14px;
  color: #777085;
}
.menu-row:last-child {
  border: 0;
}
.note {
  text-align: center;
  margin-top: 22px;
}
.profile > view:nth-child(2) {
  flex: 1;
  min-width: 0;
}
.profile-edit {
  margin: 0;
  padding: 6px 8px;
  background: #ffffff77;
  border-radius: 8px;
  color: #a18abd;
  font-size: 10px;
  line-height: 1.5;
}
.profile-edit::after,
.mine-records button::after,
.mine-tools button::after {
  border: 0;
}
.mine-records {
  display: flex;
  gap: 8px;
  margin: 4px 0 25px;
}
.mine-records button {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 16px 5px;
  border-radius: 15px;
  background: white;
  line-height: 1.6;
  font-size: 11px;
  color: #8c829b;
}
.mine-records button > text,
.mine-tools button > text {
  display: block;
  margin-top: 7px;
}
.entry-state {
  font-size: 10px;
  color: #baaacb;
}
.entry-note {
  display: block;
  margin-top: 6px;
  font-size: 10px;
  color: #b5a9c2;
}
.mine-heading {
  display: block;
  font-size: 14px;
  color: #847391;
  font-weight: 600;
  margin: 18px 4px 12px;
}
.mine-tools {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 26px;
}
.mine-tools button {
  min-width: 0;
  margin: 0;
  padding: 20px 5px 15px;
  line-height: 1.5;
  background: white;
  border-radius: 17px;
  font-size: 12px;
  color: #897a99;
}
</style>
