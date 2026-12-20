import type { EchoSavedDashboardProfile } from "../model/dashboard";
import { bindDialog } from "./dialog";
import { escapeHtml } from "./fields";
import { seedMenuCanvasOrder } from "./menu-model";
import { dashSettings, profileSettings } from "./profile-model";

export function libraryMarkup(savedProfiles: EchoSavedDashboardProfile[], selectedProfileId: string) {
  return `<div class="section" id="setup-library"><h3>Dash Library (${savedProfiles.length})</h3><div class="hint">A Dash name is permanent. Select it to edit its own settings, add a blank Dash, or copy the selected Dash under a new name.</div>
        <div class="row"><label for="saved-profile">Dash name</label><select id="saved-profile"><option value="">Select a Dash</option>${savedProfiles.map((profile: any) => `<option value="${escapeHtml(profile.id)}" ${profile.id === selectedProfileId ? "selected" : ""}>${escapeHtml(profile.name)}</option>`).join("")}</select></div>
        <div class="row"><button id="add-profile" type="button">Add Dash</button><button id="copy-profile" type="button" ${selectedProfileId ? "" : "disabled"}>Copy Dash</button><button id="remove-profile" type="button" ${selectedProfileId ? "" : "disabled"}>Delete Dash</button></div><div id="dash-library-status" class="hint" aria-live="polite"></div></div>`;
}

interface ProfileEditor {
  selectProfile(id: string, resetMenu?: boolean): void;
  setLocalConfig(patch: Record<string, unknown>): void;
  emit(patch: Record<string, unknown>, rerender: boolean): void;
  getCurrentConfig(): any;
  readonly savingDraft: boolean;
  beginSave(): void;
  persistBuilderConfig(config: any): Promise<void>;
  commitSave(config: any, id: string): void;
  rejectSave(): void;
  finishSave(): void;
}

export function bindProfileActions(
  root: ShadowRoot,
  savedProfiles: EchoSavedDashboardProfile[],
  selectedProfileId: string,
  editor: ProfileEditor,
) {
  root.querySelector<HTMLSelectElement>("#saved-profile")?.addEventListener("change", (event) => {
    // This select is an editor-only choice.  Do not let the bubbling change
    // event be interpreted by Home Assistant as a replacement dashboard
    // configuration; that used to drop saved_profiles from the master setup.
    event.stopPropagation();
    const id = (event.target as HTMLSelectElement).value;
    editor.selectProfile(id, true);
    const profile = savedProfiles.find((item) => item.id === id);
    if (profile) {
      editor.setLocalConfig({ ...profileSettings(profile), saved_profiles: savedProfiles, active_profile_id: profile.id });
    } else {
      editor.setLocalConfig({ saved_profiles: savedProfiles, active_profile_id: "" });
    }
  });

  const openBuilderDialog = bindDialog(root, savedProfiles);
  const requestDashName = async (title: string, message: string): Promise<string | undefined> => {
    const result = await openBuilderDialog({ title, message, kind: "name", confirmLabel: "Use name" });
    if (typeof result !== "string" || !result) return undefined;
    return result;
  };
  root.querySelector<HTMLButtonElement>("#add-profile")?.addEventListener("click", async () => {
    const name = await requestDashName("Create a new Dash", "Choose a permanent name for this blank Dash.");
    if (!name) return;
    const id = `dash-${Date.now()}`;
    const profile: EchoSavedDashboardProfile = { id, name, menus: [], settings: { menus: [], menu_toggles: [], menu_statuses: [], camera_order: [], camera_overlays: {}, camera_spans: {}, camera_refresh_interval: 3000, camera_refresh_intervals: {}, camera_person_entities: {}, person_detection: { animation: "soft-pulse", color: "#ffc107", show_badge: false, badge_text: "Person" }, detection_types: [{ id: "person", label: "Person", match: "person", animation: "soft-pulse", color: "#ffc107", show_badge: false, badge_text: "Person" }, { id: "dog", label: "Dog", match: "dog", animation: "soft-pulse", color: "#0876d1", show_badge: true, badge_text: "Dog" }], camera_detections: {}, kiosk_mode: "inherit", echo_target: "", echo_mode: "Streamed", echo_dashboard_when_idle: false } };
    editor.selectProfile(id);
    editor.emit({ ...profileSettings(profile), saved_profiles: [...savedProfiles, profile], active_profile_id: id }, true);
  });
  root.querySelector<HTMLButtonElement>("#copy-profile")?.addEventListener("click", async () => {
    const source = savedProfiles.find((profile) => profile.id === selectedProfileId);
    if (!source) return;
    const name = await requestDashName(`Copy “${source.name}”`, "Choose a new permanent name for the copied Dash.");
    if (!name) return;
    const id = `dash-${Date.now()}`;
    const copied: EchoSavedDashboardProfile = { ...JSON.parse(JSON.stringify(source)), id, name };
    editor.selectProfile(id);
    editor.emit({ ...profileSettings(copied), saved_profiles: [...savedProfiles, copied], active_profile_id: id }, true);
  });
  root.querySelector<HTMLButtonElement>("#remove-profile")?.addEventListener("click", async () => {
    const profile = savedProfiles.find((item) => item.id === selectedProfileId);
    if (!profile || await openBuilderDialog({ title: `Delete Dash “${profile.name}”?`, message: "This removes it from the builder library. Existing Echo dashboards will not be changed.", kind: "confirm", confirmLabel: "Delete Dash" }) !== true) return;
    const next = savedProfiles.filter((item: any) => item.id !== profile.id);
    editor.selectProfile("");
    editor.emit({ saved_profiles: next, active_profile_id: "" }, true);
  });
  root.querySelector<HTMLButtonElement>("#save-profile")?.addEventListener("click", () => {
    const previous = savedProfiles.find((profile) => profile.id === selectedProfileId);
    if (editor.savingDraft) return;
    const showSaveStatus = (message: string) => root.querySelectorAll<HTMLElement>("#save-profile-status, [data-preview-save-status]").forEach((status) => { status.textContent = message; });
    if (!previous) { showSaveStatus("Select or add a Dash first."); return; }
    const current = editor.getCurrentConfig();
    // Saving the Dash is the durable hand-off point for the shared canvas.
    // Seed an order for legacy menus here so the applied dashboard uses the
    // same mixed order already visible in the editor preview.
    const canvasMenus = seedMenuCanvasOrder(current.menus || []);
    const profile: EchoSavedDashboardProfile = {
      ...previous,
      menus: canvasMenus,
      settings: dashSettings(current),
    };
    const next = { ...current, menus: canvasMenus, saved_profiles: [...savedProfiles.filter((item) => item.id !== profile.id), profile], active_profile_id: profile.id };
    // Save Dash is the durable, intentional save point for the builder
    // library.  It must not depend on Home Assistant's generic editor footer.
    // Home Assistant sends this stored configuration straight back through
    // setConfig(). It is already on screen, so retain the current DOM for
    // this ordinary save instead of rebuilding the entire editor.
    editor.beginSave();
    showSaveStatus("Saving draft…");
    void editor.persistBuilderConfig(next).then(() => {
      editor.commitSave(next, profile.id);
      // Saving persists the already-visible Dash.  Rebuilding the whole
      // editor here made every section re-measure and visibly jump.
      // Structural actions (add/copy/delete) still deliberately render.
      showSaveStatus(`Saved Dash “${profile.name}”.`);
    }).catch((error) => {
      editor.rejectSave();
      showSaveStatus(`Could not save this Dash: ${String(error)}`);
    }).finally(() => {
      editor.finishSave();
      root.querySelectorAll<HTMLButtonElement>("[data-preview-save-draft]").forEach((button) => { button.disabled = false; });
    });
  });
  return openBuilderDialog;
}
