import type { EchoTarget, Hass } from "./contracts";

type Emit = (patch: Record<string, unknown>, rerender?: boolean) => void;

interface PresentationEditor {
  readonly hass: Hass | undefined;
  readonly standardDashboards: ReadonlyArray<{ title: string; url_path: string }>;
  clearDeploymentError(): void;
  emit: Emit;
}

export async function applyEchoPresentationControls(
  root: ShadowRoot,
  target: EchoTarget,
  editor: Pick<PresentationEditor, "hass">,
) {
  for (const control of target?.presentationControls || []) {
    const input = root.querySelector<HTMLInputElement>(`[data-echo-control="${CSS.escape(control.entity)}"]`);
    if (!input || !editor.hass?.callService) continue;
    if (control.domain === "switch") await editor.hass.callService("switch", input.checked ? "turn_on" : "turn_off", { entity_id: control.entity });
    else if (control.domain === "number" || control.domain === "input_number") {
      const value = Number(input.value);
      if (Number.isFinite(value)) await editor.hass.callService(control.domain, "set_value", { entity_id: control.entity, value });
    } else if (control.domain === "select" && input.value) {
      await editor.hass.callService("select", "select_option", { entity_id: control.entity, option: input.value });
    }
  }
}

export function bindTargetAndStandard(root: ShadowRoot, targets: EchoTarget[], editor: PresentationEditor) {
  const { emit } = editor;
  root.querySelector<HTMLSelectElement>("#echo-target")?.addEventListener("change", (event) => {
    const key = (event.target as HTMLSelectElement).value;
    const target = targets.find((item) => item.key === key);
    editor.clearDeploymentError();
    emit({
      echo_target: key,
      echo_mode: "Streamed",
      echo_dashboard_when_idle: Boolean(target && editor.hass?.states[target.idle]?.state === "on"),
    });
  });
  root.querySelector<HTMLButtonElement>("#echo-apply-standard")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const status = root.querySelector<HTMLElement>("#standard-dashboard-status");
    const target = targets.find((item) => item.key === (root.querySelector<HTMLSelectElement>("#echo-target")?.value || ""));
    const title = root.querySelector<HTMLSelectElement>("#standard-dashboard")?.value || "";
    if (!target || !title) { if (status) status.textContent = "Select an Echo Show and a dashboard first."; return; }
    button.disabled = true;
    if (status) status.textContent = "Assigning the standard dashboard…";
    try {
      const dashboard = editor.standardDashboards.find((item) => item.title === title);
      if (!dashboard?.url_path) throw new Error(`The selected dashboard “${title}” no longer exists.`);
      const mode = "Streamed";
      const idle = root.querySelector<HTMLInputElement>("#echo-idle")?.checked || false;
      await editor.hass?.callService?.("select", "select_option", { entity_id: target.dashboard, option: mode });
      await editor.hass?.callService?.("switch", idle ? "turn_on" : "turn_off", { entity_id: target.idle });
      await applyEchoPresentationControls(root, target, editor);
      // Show 5 exposes its Dashboard-to-show selector as “Automatic”, so a
      // title cannot be selected there. TECHO5's path command works for both
      // standard dashboards and builder-created ones.
      if (target.attachMode === "service") {
        const backendDeploy = Boolean(editor.hass?.services?.echo_dash_builder?.deploy_dashcast);
        if (backendDeploy) {
          await editor.hass?.callService?.("echo_dash_builder", "deploy_dashcast", { device: target.actionPrefix, dashboard_path: `/${dashboard.url_path}`, mode, dashboard_entity: target.dashboard });
        } else {
          await editor.hass?.callService?.("esphome", `${target.actionPrefix}_dashboard_path`, { path: `/${dashboard.url_path}` });
          await editor.hass?.callService?.("esphome", `${target.actionPrefix}_dashboard_show`, {});
        }
      } else {
        const options = editor.hass?.states?.[target.dashboardToShow]?.attributes?.options || [];
        if (!options.includes(title)) throw new Error(`Home Assistant has not listed “${title}” in this Echo’s Dashboard to show options yet.`);
        await editor.hass?.callService?.("select", "select_option", { entity_id: target.dashboardToShow, option: title });
      }
      if (status) status.textContent = `Applied standard dashboard “${title}” to ${target.label}.`;
    } catch (error) {
      if (status) status.textContent = `Could not apply the standard dashboard: ${String(error)}`;
    } finally { button.disabled = false; }
  });
}

export function bindConnectionFields(root: ShadowRoot, emit: Emit) {
  root.querySelector<HTMLInputElement>("#dashcast-enabled")?.addEventListener("change", (event) => emit({ dashcast_enabled: (event.target as HTMLInputElement).checked }, false));
  root.querySelector<HTMLInputElement>("#dashcast-url")?.addEventListener("change", (event) => {
    const address = (event.target as HTMLInputElement).value.trim().replace(/^https?:\/\//i, "");
    emit({ dashcast_server_address: address, dashcast_url: address }, false);
  });
  root.querySelector<HTMLButtonElement>("#dashcast-test")?.addEventListener("click", async () => {
    const status = root.querySelector<HTMLElement>("#dashcast-status"); const url = root.querySelector<HTMLInputElement>("#dashcast-url")?.value.trim() || "";
    if (!/^(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\]):(?:[1-9][0-9]{0,4})$/.test(url)) { if (status) status.textContent = "Enter the DashCast address as host:port, for example dashcast.example:9555."; return; }
    if (status) status.textContent = "Testing connection…";
    try { if (status) status.textContent = "Address format accepted. TECHO5 will verify the encrypted connection when the Echo connects."; }
    catch (error) { if (status) status.textContent = `Address validation failed: ${String(error).replace(/^Error:\s*/, "")}`; }
  });
  root.querySelector<HTMLInputElement>("#echo-idle")?.addEventListener("change", (event) => emit({ echo_dashboard_when_idle: (event.target as HTMLInputElement).checked }));
}
