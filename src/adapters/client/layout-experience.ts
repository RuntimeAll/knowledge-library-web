import { requestData } from "./http";
import type { LayoutExperienceVersion } from "../../core/layout-experience";
import type { ClientTemplateOption } from "../../core/client-task";
export const layoutExperienceApi = {
  options: () =>
    requestData<ClientTemplateOption[]>(
      "/knowledge/experience-versions/options",
    ).then((values) =>
      values.filter((item) =>
        item.schemaVersion == null || item.schemaVersion === "kb-layout-template/v1",
      ),
    ),
  version: (id: string) =>
    requestData<LayoutExperienceVersion>(
      `/knowledge/experience-versions/${encodeURIComponent(id)}`,
    ),
  previewAsset: (id: string) =>
    requestData<{ url: string; expiresInSeconds: number; contentType: string }>(
      `/knowledge/asset/${encodeURIComponent(id)}/preview`,
    ),
};
