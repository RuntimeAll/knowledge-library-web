import { taskTypeLabels } from "./task-center";

export interface TaskAvailability {
  taskType: string;
  available: boolean;
  badge: string;
  message: string;
}
export interface AvailabilityCommand {
  path: string;
  body: Record<string, unknown>;
  taskType?: string;
}
export function parseAvailableTaskTypes(
  value?: string,
): readonly string[] | null {
  if (!value?.trim()) return null;
  const types = value.split(",").map((type) => type.trim());
  if (
    types.some(
      (type) => !Object.prototype.hasOwnProperty.call(taskTypeLabels, type),
    )
  )
    return [];
  return [...new Set(types)];
}
export function taskTypeAvailability(
  taskType: string,
  availableTypes: readonly string[] | null,
): TaskAvailability {
  const available =
    availableTypes === null || availableTypes.includes(taskType);
  const known = Object.prototype.hasOwnProperty.call(taskTypeLabels, taskType);
  return {
    taskType,
    available,
    badge: available ? "" : known ? "待接入" : "待核对",
    message: available
      ? ""
      : known
        ? `${taskTypeLabels[taskType]}待接入，可先保存制作要求和参考资料，暂时不能发布。`
        : "请先查看原任务，核对这次资料处理类型。已保存的要求和成品仍保留。",
  };
}
function specType(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const type = (value as { taskType?: unknown }).taskType;
  return typeof type === "string" ? type : "";
}
/** Only actions that create another execution are gated; reads/confirmation stay available. */
export function newExecutionTaskType(
  command: AvailabilityCommand,
  currentTaskType = "",
): string | null {
  if (command.path === "/tasks") return specType(command.body.spec);
  if (/^\/tasks\/[^/]+\/(?:continue|rework|reassign)$/.test(command.path))
    return (
      specType(command.body.nextSpec) ||
      specType(command.body.spec) ||
      command.taskType ||
      currentTaskType
    );
  return null;
}
export const taskAvailability = {
  availableTypes(): readonly string[] | null {
    return parseAvailableTaskTypes(
      import.meta.env?.VITE_TASK_CENTER_AVAILABLE_TYPES,
    );
  },
  forType(type: string): TaskAvailability {
    return taskTypeAvailability(type, taskAvailability.availableTypes());
  },
  forCommand(
    command: AvailabilityCommand,
    currentTaskType = "",
  ): TaskAvailability | null {
    const type = newExecutionTaskType(command, currentTaskType);
    return type === null ? null : taskAvailability.forType(type);
  },
  summary(): string {
    const types = taskAvailability.availableTypes();
    if (types === null) return "";
    if (!types.length) return "任务发布暂未开放，可以先保存草稿。";
    const names = types.map((type) =>
      type === "ADHOC" ? "通用文档" : taskTypeLabels[type],
    );
    return `当前可发布：${names.join("、")}。其他类型可先保存草稿。`;
  },
};
