import type { EchoCameraAction } from "../model/dashboard";
import type { Hass } from "./contracts";
import { moveCameraToPosition } from "./menu-model";
import type { bindProfileActions } from "./profiles";

interface CameraActions {
  readonly config: any;
  getCurrentConfig: () => any;
  getHass: () => Hass | undefined;
  emit: (patch: Record<string, unknown>, rerender?: boolean) => void;
}

export function bindStaleCameras(
  root: ShadowRoot, state: CameraActions, staleCameraRefs: readonly string[],
  openBuilderDialog: ReturnType<typeof bindProfileActions>,
) {
  root.querySelector<HTMLButtonElement>("#remove-stale-cameras")?.addEventListener("click", async () => {
    if (!staleCameraRefs.length) return;
    const confirmed = await openBuilderDialog({ title: "Remove unavailable cameras?", message: `This removes ${staleCameraRefs.length} unavailable camera reference${staleCameraRefs.length === 1 ? "" : "s"} from every menu and deletes their saved camera settings. Existing Echo dashboards are not changed until you apply the Dash again.`, kind: "confirm", confirmLabel: "Remove cameras" });
    if (confirmed !== true) return;
    const remove = new Set(staleCameraRefs);
    const nextMenus = (state.config.menus || []).map((menu: any) => ({ ...menu, cameras: (menu.cameras || []).filter((entity: string) => !remove.has(entity)) }));
    const strip = (value: any) => Object.fromEntries(Object.entries(value || {}).filter(([key]) => !remove.has(key)));
    state.emit({ menus: nextMenus, camera_order: (state.config.camera_order || []).filter((entity: string) => !remove.has(entity)), camera_overlays: strip(state.config.camera_overlays), camera_spans: strip(state.config.camera_spans), camera_heights: strip(state.config.camera_heights), camera_refresh_intervals: strip(state.config.camera_refresh_intervals), camera_detections: strip(state.config.camera_detections), camera_person_entities: strip(state.config.camera_person_entities) }, true);
  });
}

export function bindCameraActions(root: ShadowRoot | HTMLElement, state: CameraActions) {
  const readActionLibrary = (): EchoCameraAction[] => state.getCurrentConfig().action_library || [];
  root.querySelector<HTMLButtonElement>("#add-camera-action")?.addEventListener("click", () => {
    const next = readActionLibrary(); let index = next.length + 1; while (next.some((action) => action.id === `action-${index}`)) index += 1;
    next.push({ id: `action-${index}`, label: `Button ${index}`, service: "", target_entity: "", enabled: true }); state.emit({ action_library: next }, true);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-action-remove]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.actionRemove || ""; const next = readActionLibrary().filter((action) => action.id !== id); const assignments = { ...(state.config.camera_actions || {}) };
    Object.keys(assignments).forEach((camera) => { assignments[camera] = assignments[camera].filter((actionId: string) => actionId !== id); }); state.emit({ action_library: next, camera_actions: assignments }, true);
  }));
  root.querySelectorAll<HTMLInputElement>("[data-action-label], [data-action-service], [data-action-target], [data-action-icon]").forEach((input) => input.addEventListener("change", () => state.emit({ action_library: state.getCurrentConfig().action_library }, false)));
  root.querySelectorAll<HTMLButtonElement>("[data-camera-action-add]").forEach((button) => button.addEventListener("click", () => {
    const camera = button.dataset.cameraActionAdd || ""; const assignments = { ...(state.config.camera_actions || {}) }; const current = [...(assignments[camera] || [])]; const available = readActionLibrary().find((action) => !current.includes(action.id)); if (!available) return; current.push(available.id); assignments[camera] = current; state.emit({ camera_actions: assignments }, true);
  }));
  root.querySelectorAll<HTMLSelectElement>("[data-camera-action-select]").forEach((select) => select.addEventListener("change", () => state.emit({ camera_actions: state.getCurrentConfig().camera_actions }, false)));
  root.querySelectorAll<HTMLButtonElement>("[data-camera-action-move]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest<HTMLElement>("[data-camera-actions]");
    if (!row) return;
    const entity = row.dataset.cameraActions;
    const index = Number(button.dataset.cameraActionIndex);
    if (!entity || !Number.isInteger(index)) return;
    const config = state.getCurrentConfig();
    const list = [...(config.camera_actions?.[entity] || [])];
    const next = button.dataset.cameraActionMove === "up" ? index - 1 : index + 1;
    if (index < 0 || index >= list.length || next < 0 || next >= list.length) return;
    [list[index], list[next]] = [list[next], list[index]];
    state.emit({ camera_actions: { ...(config.camera_actions || {}), [entity]: list } }, false);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-camera-action-remove]").forEach((button) => button.addEventListener("click", () => {
    const row = button.closest<HTMLElement>("[data-camera-actions]");
    if (!row) return;
    const entity = row.dataset.cameraActions;
    const index = Number(button.dataset.cameraActionIndex);
    if (!entity || !Number.isInteger(index)) return;
    const config = state.getCurrentConfig();
    const list = [...(config.camera_actions?.[entity] || [])];
    list.splice(index, 1);
    state.emit({ camera_actions: { ...(config.camera_actions || {}), [entity]: list } }, false);
  }));
}

export function bindOverlay(
  root: ShadowRoot, state: CameraActions, cameras: readonly { entityId: string; label: string }[],
) {
  type PreviewCanvas = HTMLElement & {
    config?: { items?: { kind: string; camera?: { entity: string } }[] };
    setConfig?: (config: PreviewCanvas["config"]) => void;
    hass?: Hass;
  };
  const updateOverlay = (entity: string) => {
    const currentConfig = state.getCurrentConfig();
    const next = { ...(currentConfig.camera_overlays || {}) };
    const previous = { ...(next[entity] || {}) };
    const show = root.querySelector<HTMLInputElement>(`[data-overlay-show="${entity}"]`)?.checked !== false;
    next[entity] = { ...previous, show, horizontal: root.querySelector<HTMLSelectElement>(`[data-overlay-h="${entity}"]`)?.value || previous.horizontal || "left", vertical: root.querySelector<HTMLSelectElement>(`[data-overlay-v="${entity}"]`)?.value || previous.vertical || "bottom", fit: root.querySelector<HTMLSelectElement>(`[data-camera-fit="${entity}"]`)?.value || previous.fit || "adaptive" };
    root.querySelectorAll<HTMLElement>(`[data-overlay-h="${entity}"], [data-overlay-v="${entity}"]`).forEach((select) => select.closest(".overlay-position")?.classList.toggle("overlay-position-hidden", !show));
    // Commit the per-camera change without rebuilding the editor. A full
    // render would destroy the open settings modal before the user can
    // verify the toggle or edit the next camera.
    state.emit({ camera_overlays: next }, false);
    const previewTile = root.querySelector<HTMLElement>(`[data-camera-tile="${CSS.escape(entity)}"]`);
    if (previewTile) {
      let label = previewTile.querySelector<HTMLElement>("b");
      if (show && !label) {
        label = document.createElement("b");
        label.textContent = cameras.find((camera) => camera.entityId === entity)?.label || entity;
        previewTile.prepend(label);
      }
      if (label) label.hidden = !show;
    }
    // The live preview is rendered by echo-menu-canvas, not by the static
    // layout markup above. Refresh only this camera item so the checkbox is
    // immediately reflected without closing the settings modal.
    const liveCanvas = root.querySelector<PreviewCanvas>("[data-menu-preview] echo-menu-canvas");
    if (liveCanvas?.config && liveCanvas.setConfig) {
      const nextItems = (liveCanvas.config.items || []).map((item) => item.kind === "camera" && item.camera?.entity === entity
        ? { ...item, camera: { ...item.camera, name_overlay: next[entity] } }
        : item);
      liveCanvas.setConfig({ ...liveCanvas.config, items: nextItems });
      liveCanvas.hass = state.getHass();
    }
  };
  root.querySelectorAll<HTMLInputElement>("[data-overlay-show]").forEach((input) => input.addEventListener("change", () => updateOverlay(input.dataset.overlayShow || "")));
  root.querySelectorAll<HTMLSelectElement>("[data-overlay-h], [data-overlay-v], [data-camera-fit]").forEach((input) => input.addEventListener("change", () => updateOverlay((input.dataset.overlayH || input.dataset.overlayV || input.dataset.cameraFit || ""))));
}

export function bindDetectionChanges(root: ShadowRoot | HTMLElement, state: CameraActions, cameraOrder: string[]) {
  root.querySelectorAll<HTMLSelectElement>("[data-camera-refresh]").forEach((input) => input.addEventListener("change", () => {
    const next = { ...(state.config.camera_refresh_intervals || {}) };
    const entity = input.dataset.cameraRefresh || "";
    if (Number(input.value) > 0) next[entity] = Number(input.value);
    else delete next[entity];
    state.emit({ camera_refresh_intervals: next }, false);
  }));
  root.querySelector<HTMLSelectElement>("#camera-refresh-default")?.addEventListener("change", (event) => {
      state.emit({ camera_refresh_interval: Math.max(100, Number((event.target as HTMLSelectElement).value)) }, false);
  });
  const updateDetections = () => { const current = state.getCurrentConfig(); state.emit({ detection_types: current.detection_types, camera_detections: current.camera_detections }, false); };
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-detection-label], [data-detection-match], [data-detection-animation], [data-detection-color], [data-detection-badge], [data-detection-badge-text], [data-camera-detection]").forEach((input) => input.addEventListener("change", updateDetections));
  root.querySelector<HTMLButtonElement>("#add-detection-type")?.addEventListener("click", () => {
    const next = state.getCurrentConfig().detection_types || [];
    let index = next.length + 1; while (next.some((type: any) => type.id === `detection-${index}`)) index += 1;
    state.emit({ detection_types: [...next, { id: `detection-${index}`, label: `Detection ${index}`, match: "", animation: "soft-pulse", color: "#03a9f4", show_badge: true, badge_text: `Detection ${index}` }] }, true);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-remove-detection-type]").forEach((button) => button.addEventListener("click", () => {
    const id = button.dataset.removeDetectionType || "";
    state.emit({ detection_types: (state.getCurrentConfig().detection_types || []).filter((type: any) => type.id !== id) }, true);
  }));
  root.querySelectorAll<HTMLSelectElement>("[data-order]").forEach((input) => input.addEventListener("change", () => {
    const entity = input.dataset.order || "";
    state.emit({ camera_order: moveCameraToPosition(cameraOrder, entity, Number(input.value) - 1) });
  }));
}
