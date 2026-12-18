import { kioskModeSetting, localDashboardPath } from "../dashboard-strategy";
import { menuBarLayoutKey } from "../menu-bar-grid";
import type { EchoDashboardConfig, EchoSavedDashboardProfile } from "../model/dashboard";
import { resolveLovelaceCards } from "./card-holder";
import type { EchoTarget, Hass, ManagedDashboard } from "./contracts";
import type { bindDialog } from "./dialog";
import type { editorEntities } from "./discovery";
import { getMenuProfiles, seedMenuCanvasOrder } from "./menu-model";
import { applyEchoPresentationControls } from "./presentation";
import { dashSettings } from "./profile-model";

type ApplyContext = Pick<ReturnType<typeof editorEntities>, "cameras" | "lights" | "temperatures"> & {
  canApplyDash: boolean;
  targets: EchoTarget[];
  selectedProfileId: string;
  savedProfiles: EchoSavedDashboardProfile[];
  openBuilderDialog: ReturnType<typeof bindDialog>;
};

interface ApplyEditor {
  readonly hass: Hass | undefined;
  readonly shadowRoot: ShadowRoot | null;
  getCurrentConfig(): any;
  callWS: NonNullable<Hass["callWS"]>;
  persistBuilderConfig(config: any): Promise<void>;
  set config(value: EchoDashboardConfig);
  managedDashboards: ManagedDashboard[];
  set managedDashboardsLoaded(value: boolean);
  deploymentError: string;
  render(): void;
}

function deploymentErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const details = error as { message?: unknown; error?: unknown; description?: unknown };
    for (const value of [details.message, details.error, details.description]) {
      if (typeof value === "string" && value.trim()) return value;
    }
    try { return JSON.stringify(error); } catch { /* Fall back below. */ }
  }
  return String(error);
}

export function bindManagedApply(root: ShadowRoot, context: ApplyContext, editor: ApplyEditor) {
  const { canApplyDash, targets, selectedProfileId, savedProfiles, openBuilderDialog, cameras, lights, temperatures } = context;
  root.querySelector<HTMLButtonElement>("#echo-create-dashboard")?.addEventListener("click", async (event) => {
    if (!canApplyDash) return;
    const button = event.currentTarget as HTMLButtonElement;
    let status = root.querySelector<HTMLElement>("#echo-create-status");
    const target = targets.find((item) => item.key === (root.querySelector<HTMLSelectElement>("#echo-target")?.value || ""));
    if (!target) { if (status) status.textContent = "Select an Echo Show first."; return; }
    if (!target.canAttach) { if (status) status.textContent = "This Echo is not ready to attach. Open Troubleshooting for the missing controls."; return; }
    if (!selectedProfileId || !savedProfiles.some((profile) => profile.id === selectedProfileId)) { if (status) status.textContent = "Select a Dash from the Dash Library before applying it to an Echo."; return; }
    const confirmed = await openBuilderDialog({ title: `Apply this Dash to ${target.label}?`, message: "This will create or update the builder dashboard for this Echo and make it the active dashboard.", kind: "confirm", confirmLabel: "Apply Dash" });
    if (!confirmed) return;
    button.disabled = true;
    if (status) status.textContent = "Applying this setup…";
    let created: any;
    let reusedExisting = false;
    let attached = false;
    let showError = "";
    let previousDashboardConfig: any = null;
    let urlPath = "";
    const priorDeviceState = {
      dashboard: editor.hass?.states?.[target.dashboard]?.state,
      idle: editor.hass?.states?.[target.idle]?.state,
      dashboardToShow: editor.hass?.states?.[target.dashboardToShow]?.state,
      presentation: Object.fromEntries((target.presentationControls || []).map((control: any) => [control.entity, editor.hass?.states?.[control.entity]?.state])),
    };
    let priorManagedDashboards: Array<{ id: string; title: string; url_path: string; target: string }> = [];
    try {
      // Applying is also the point at which the working builder setup becomes
      // durable.  Without this, the generated Echo dashboard could contain
      // newer menus than the builder the user returns to edit.
      const currentDraft = editor.getCurrentConfig();
      const workingConfig = { ...currentDraft, menus: seedMenuCanvasOrder(currentDraft.menus || []) };
      const selectedDash = savedProfiles.find((profile) => profile.id === selectedProfileId)!;
      const savedDash: EchoSavedDashboardProfile = { ...selectedDash, menus: workingConfig.menus || [], settings: dashSettings(workingConfig) };
      const currentConfig = {
        ...workingConfig,
        saved_profiles: [...savedProfiles.filter((profile) => profile.id !== savedDash.id), savedDash],
        active_profile_id: savedDash.id,
      };
      const configuredMenus = getMenuProfiles(currentConfig, cameras, lights, temperatures);
      const invalidNavigation = configuredMenus.find((menu) => menu.action === "navigate" && !localDashboardPath(menu.destination));
      if (invalidNavigation) throw new Error(`Menu “${invalidNavigation.label}” needs a valid Home Assistant destination path, such as /lovelace/0.`);
      const lovelaceCards = await resolveLovelaceCards((message) => editor.callWS(message), currentConfig, configuredMenus);
      await editor.persistBuilderConfig(currentConfig);
      editor.config = { ...currentConfig, echo_managed: false };
      const existing = await editor.callWS({ type: "lovelace/dashboards/list" });
      const storageDashboards = (Array.isArray(existing) ? existing : []).filter((item: any) => item.mode === "storage" && item.id && item.url_path);
      const managedForTarget = await Promise.all(storageDashboards.map(async (dashboard: any) => {
        const saved = await editor.callWS({ type: "lovelace/config", url_path: dashboard.url_path });
        const strategy = saved?.strategy;
        return strategy?.type === "custom:echo-show" && strategy.echo_managed === true && String(strategy.echo_target || "") === target.key
          ? { id: String(dashboard.id), title: String(dashboard.title || dashboard.url_path), url_path: String(dashboard.url_path), target: target.key }
          : null;
      }));
      priorManagedDashboards = managedForTarget.filter((dashboard): dashboard is { id: string; title: string; url_path: string; target: string } => Boolean(dashboard));
      const savedProfile: any = savedProfiles.find((item: any) => item.id === selectedProfileId);
      const profileName = savedProfile?.name || "";
      const baseTitle = [target.label.trim() || "Echo Show", profileName].filter(Boolean).join(" — ");
      const slug = baseTitle.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "echo-show";
      // A device owns one builder-managed dashboard.  Reuse it instead of
      // creating a replacement: a failed attach must never leave a second
      // dashboard behind.  If legacy duplicates exist, keep the dashboard
      // currently selected on the device and remove the stale one only after
      // the updated configuration has been attached successfully.
      const selectedDashboardTitle = String(editor.hass?.states[target.dashboardToShow]?.state || "");
      const existingForTarget = priorManagedDashboards.find((dashboard) => dashboard.title === selectedDashboardTitle) || priorManagedDashboards[0];
      let title: string;
      if (existingForTarget) {
        created = existingForTarget;
        reusedExisting = true;
        urlPath = existingForTarget.url_path;
        title = existingForTarget.title;
        previousDashboardConfig = await editor.callWS({ type: "lovelace/config", url_path: urlPath });
      } else {
        const usedPaths = new Set<string>(storageDashboards.map((item: any) => String(item.url_path || "")));
        urlPath = slug;
        let suffix = 2;
        while (usedPaths.has(urlPath)) urlPath = `${slug}-${suffix++}`;
        title = suffix === 2 ? baseTitle : `${baseTitle} ${suffix - 1}`;
        created = await editor.callWS({ type: "lovelace/dashboards/create", url_path: urlPath, title, show_in_sidebar: false, require_admin: false });
      }
      const menus = configuredMenus;
      const strategyConfig = {
        type: "custom:echo-show",
        title,
        menus,
        menu_toggles: currentConfig.menu_toggles,
        menu_statuses: currentConfig.menu_statuses,
        menu_bar_layout: currentConfig.menu_bar_layout,
        echo_managed: true,
        included_cameras: currentConfig.included_cameras,
        included_lights: currentConfig.included_lights,
        menu: currentConfig.menu,
        lovelace_cards: lovelaceCards,
        kiosk_mode: kioskModeSetting(currentConfig.kiosk_mode, "enabled"),
        camera_overlays: currentConfig.camera_overlays,
        camera_spans: currentConfig.camera_spans,
        camera_heights: currentConfig.camera_heights,
        min_tile_width: currentConfig.min_tile_width,
        camera_layout_mode: currentConfig.camera_layout_mode,
        camera_positions: currentConfig.camera_positions,
        camera_order: currentConfig.camera_order,
        camera_refresh_interval: currentConfig.camera_refresh_interval,
        camera_refresh_intervals: currentConfig.camera_refresh_intervals,
        camera_person_entities: currentConfig.camera_person_entities,
        person_detection: currentConfig.person_detection,
        detection_types: currentConfig.detection_types,
        camera_detections: currentConfig.camera_detections,
        echo_target: target.key,
        echo_dashboard: title,
        echo_mode: "Streamed",
        echo_dashboard_when_idle: currentConfig.echo_dashboard_when_idle,
      };
      await editor.callWS({ type: "lovelace/config/save", url_path: urlPath, config: { strategy: strategyConfig } });
      const mode = "Streamed";
      const idle = root.querySelector<HTMLInputElement>("#echo-idle")?.checked || false;
      if (!editor.hass?.callService) throw new Error("Home Assistant device controls are unavailable.");
      await editor.hass.callService("select", "select_option", { entity_id: target.dashboard, option: mode });
      await editor.hass.callService("switch", idle ? "turn_on" : "turn_off", { entity_id: target.idle });
      await applyEchoPresentationControls(root, target, editor);
      // TECHO5 can show a dashboard directly by its Lovelace path. This is
      // essential for devices such as Show 5 whose Dashboard-to-show selector
      // deliberately contains only “Automatic”; waiting for a title there
      // leaves a newly created dashboard unattached.
      const backendDeploy = Boolean(editor.hass.services?.echo_dash_builder?.deploy_dashcast);
      if (backendDeploy) {
        // DashCast configuration is independent of whether this Echo exposes
        // direct path/show services or only dashboard selector entities.
        await editor.hass.callService("echo_dash_builder", "deploy_dashcast", { device: target.actionPrefix, dashboard_path: `/${urlPath}`, mode, dashboard_entity: target.dashboard });
      }
      if (target.attachMode === "service") {
        if (!backendDeploy) {
          await editor.hass.callService("esphome", `${target.actionPrefix}_dashboard_path`, { path: `/${urlPath}` });
          await editor.hass.callService("esphome", `${target.actionPrefix}_dashboard_show`, {});
        }
      } else {
        const options = editor.hass.states?.[target.dashboardToShow]?.attributes?.options || [];
        if (!options.includes(title)) throw new Error(`Home Assistant has not listed “${title}” in this Echo’s Dashboard to show options yet.`);
        await editor.hass.callService("select", "select_option", { entity_id: target.dashboardToShow, option: title });
      }
      attached = true;
      const retained: Array<{ id: string; title: string; url_path: string; target: string }> = [];
      const removalErrors: string[] = [];
      for (const previous of priorManagedDashboards) {
        if (previous.id === String(created.id)) continue;
        try {
          await editor.callWS({ type: "lovelace/dashboards/delete", dashboard_id: previous.id });
        } catch (error) {
          retained.push(previous);
          removalErrors.push(`${previous.title}: ${String(error)}`);
        }
      }
      editor.managedDashboards = [
        ...editor.managedDashboards.filter((dashboard) => dashboard.target !== target.key),
        ...retained,
        { id: String(created.id), title, url_path: urlPath, target: target.key, menuBarKey: menuBarLayoutKey(strategyConfig) },
      ];
      editor.managedDashboardsLoaded = true;
      editor.deploymentError = "";
      editor.render();
      status = editor.shadowRoot?.querySelector<HTMLElement>("#echo-create-status") || null;
      if (status) {
        status.textContent = (removalErrors.length
          ? `Applied the setup to ${target.label}. Home Assistant could not remove every previous builder dashboard, so those are still listed for removal: ${removalErrors.join("; ")}`
          : priorManagedDashboards.length
            ? `Applied the setup to ${target.label}; its previous builder dashboard${priorManagedDashboards.length === 1 ? " was" : "s were"} replaced. Your saved setups and builder preview remain.`
            : `Applied the setup to ${target.label}. Your saved setups and builder preview remain.`)
          + (showError ? ` The dashboard was attached, but could not be shown immediately: ${showError}` : "");
      }
    } catch (error) {
      editor.deploymentError = deploymentErrorMessage(error);
      if (reusedExisting && previousDashboardConfig && !attached) {
        try {
          await editor.callWS({ type: "lovelace/config/save", url_path: urlPath, config: previousDashboardConfig });
        } catch (rollbackError) {
          editor.deploymentError += ` Rollback of the previous dashboard also failed: ${String(rollbackError)}`;
        }
      }
      if (!attached && editor.hass?.callService) {
        const rollbackErrors: string[] = [];
        const restore = async (label: string, operation: () => Promise<unknown>) => {
          try { await operation(); } catch (restoreError) { rollbackErrors.push(`${label}: ${String(restoreError)}`); }
        };
        if (priorDeviceState.dashboard) await restore("dashboard mode", () => editor.hass!.callService!("select", "select_option", { entity_id: target.dashboard, option: priorDeviceState.dashboard }));
        if (priorDeviceState.idle) await restore("idle switch", () => editor.hass!.callService!("switch", priorDeviceState.idle === "on" ? "turn_on" : "turn_off", { entity_id: target.idle }));
        if (target.attachMode !== "service" && priorDeviceState.dashboardToShow) await restore("dashboard selection", () => editor.hass!.callService!("select", "select_option", { entity_id: target.dashboardToShow, option: priorDeviceState.dashboardToShow }));
        for (const control of target.presentationControls || []) {
          const previous = priorDeviceState.presentation?.[control.entity];
          if (previous === undefined || previous === null || previous === "unknown" || previous === "unavailable") continue;
          await restore(control.label, () => {
            if (control.domain === "switch") return editor.hass!.callService!("switch", previous === "on" ? "turn_on" : "turn_off", { entity_id: control.entity });
            if (control.domain === "select") return editor.hass!.callService!("select", "select_option", { entity_id: control.entity, option: previous });
            if (control.domain === "number" || control.domain === "input_number") return editor.hass!.callService!(control.domain, "set_value", { entity_id: control.entity, value: Number(previous) });
            return Promise.resolve();
          });
        }
        if (rollbackErrors.length) editor.deploymentError += ` Rollback of device presentation also failed: ${rollbackErrors.join("; ")}`;
      }
      if (created?.id && !attached && !reusedExisting) {
        try {
          await editor.callWS({ type: "lovelace/dashboards/delete", dashboard_id: created.id });
          if (status) status.textContent = `Could not apply the dashboard to ${target.label}; the unattached dashboard was removed. ${String(error)}`;
        } catch (cleanupError) {
          editor.managedDashboards.push({ id: String(created.id), title: String(created.title || target.label), url_path: String(created.url_path || ""), target: target.key });
          editor.managedDashboardsLoaded = true;
          editor.render();
          status = editor.shadowRoot?.querySelector<HTMLElement>("#echo-create-status") || null;
          if (status) status.textContent = `The dashboard could not be attached, and Home Assistant could not remove it. It is listed below so you can remove it. ${String(error)} (${String(cleanupError)})`;
        }
      } else if (created?.id && attached) {
        editor.managedDashboards = [
          ...editor.managedDashboards.filter((dashboard) => dashboard.target !== target.key),
          ...priorManagedDashboards,
          { id: String(created.id), title: String(created.title || target.label), url_path: String(created.url_path || ""), target: target.key },
        ];
        editor.managedDashboardsLoaded = true;
        editor.render();
        status = editor.shadowRoot?.querySelector<HTMLElement>("#echo-create-status") || null;
        if (status) status.textContent = `The dashboard was attached to ${target.label}, but its status could not be refreshed: ${String(error)}`;
      } else if (status) status.textContent = `Could not create the dashboard: ${editor.deploymentError}`;
      const feedback = status?.textContent || `Could not apply the dashboard: ${editor.deploymentError}`;
      editor.render();
      status = editor.shadowRoot?.querySelector<HTMLElement>("#echo-create-status") || null;
      if (status) status.textContent = feedback;
    } finally {
      const currentButton = editor.shadowRoot?.querySelector<HTMLButtonElement>("#echo-create-dashboard");
      if (currentButton === button) button.disabled = !canApplyDash;
    }
  });
}
