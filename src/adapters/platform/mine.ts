import { mineEntryAction, type MineEntry } from "../../core/mine-entries";
import { go } from "./navigation";
export function activateMineEntry(entry: MineEntry) {
  const action = mineEntryAction(entry);
  if (action.kind === "navigate") go(action.path);
  else
    uni.showModal({
      title: action.title,
      content: action.content,
      showCancel: false,
      confirmText: "知道了",
    });
}
