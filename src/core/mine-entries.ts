export interface MineEntry {
  id: string;
  label: string;
  icon: string;
  path?: string;
  purpose: string;
  plan?: string;
}
export const mineSettings: MineEntry[] = [
  {
    id: "preferences",
    label: "个人偏好",
    icon: "setting",
    path: "/pages/settings/index",
    purpose: "常用学科、教材、年级与学期，默认用于成品库查询。",
  },
  {
    id: "default-template",
    label: "默认模板",
    icon: "file-text",
    purpose: "为制作设置常用的默认资料模板。",
    plan: "待办：接入账号默认模板；目前可在具体制作任务中选择已发布模板。",
  },
  {
    id: "operation-records",
    label: "操作记录",
    icon: "clock",
    purpose: "查看保存、修改与恢复等操作的留痕。",
    plan: "待办：接入真实操作记录查询；当前制作进度可在制作记录查看。",
  },
];
export const mineTools: MineEntry[] = [
  {
    id: "templates",
    label: "资料模板",
    icon: "file-text",
    path: "/pages/templates/index",
    purpose: "按资料处理类型选择已发布的资料模板版本。",
  },
  {
    id: "taxonomy",
    label: "教材与考点",
    icon: "bookmark",
    purpose: "核对教材、章节与考点的层级和关联。",
    plan: "待办：接入手机端教材考点管理；当前可在成品库按层级筛选，维护仍在知识库后台。",
  },
  {
    id: "publication",
    label: "发布台",
    icon: "share",
    purpose: "关联成品，准备文案、配图和发布内容。",
    plan: "待办：打通手机端成品与既有发布台；当前请使用知识库后台发布台。",
  },
  {
    id: "assets",
    label: "科学素材库",
    icon: "photo",
    purpose: "查看教学配图、源稿与使用位置，便于复用。",
    plan: "待办：确认手机端素材库整合入口，尚未接通查询。",
  },
  {
    id: "lessons",
    label: "课时记录",
    icon: "calendar",
    purpose: "集中进入课时与课堂流水工具。",
    plan: "待办：整合已有课时工具，当前页面不读取或修改课时数据。",
  },
];
export const mineProfile: MineEntry = {
  id: "profile",
  label: "编辑个人资料",
  icon: "account",
  purpose: "维护个人资料空间显示信息。",
  plan: "待办：接入真实账号资料编辑；当前展示知识库账号的现有身份。",
};
export const mineRecordEntries: MineEntry[] = [
  {
    id: "completed",
    label: "已完成",
    icon: "checkmark-circle",
    purpose: "集中查看已完成的制作任务。",
    plan: "待办：接入按完成状态查询的快捷入口；目前可从全部制作记录查看每个任务的真实状态。",
  },
  {
    id: "pending",
    label: "待处理",
    icon: "clock",
    purpose: "集中查看仍需处理的任务。",
    plan: "待办：接入按待处理状态查询的快捷入口；目前可从全部制作记录查看进度和原因。",
  },
  {
    id: "records",
    label: "全部制作记录",
    icon: "list",
    path: "/pages/records/index",
    purpose: "查看当前账号的真实制作任务与结果。",
  },
];
export function mineEntryAction(entry: MineEntry) {
  return entry.path
    ? { kind: "navigate" as const, path: entry.path }
    : {
        kind: "pending" as const,
        title: `${entry.label} · 待办`,
        content: `${entry.purpose}\n\n${entry.plan || "待办：该入口尚未接通。"}`,
      };
}
