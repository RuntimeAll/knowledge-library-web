import { requestData } from "./http";
import {
  preferenceInput,
  type ClientPreferences,
} from "../../core/client-preferences";
export const clientPreferencesApi = {
  get: () => requestData<ClientPreferences>("/knowledge/client/preferences"),
  save: (input: ClientPreferences) =>
    requestData<ClientPreferences>(
      "/knowledge/client/preferences",
      "PUT",
      preferenceInput(input),
    ),
};
