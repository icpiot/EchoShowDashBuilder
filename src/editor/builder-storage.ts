import type { Hass, ManagedDashboard } from "./contracts";

type CallWS = NonNullable<Hass["callWS"]>;
type BuilderLocation = Pick<Location, "pathname" | "assign">;

export async function ensureBuilderTitle(callWS: CallWS, location: BuilderLocation) {
  const urlPath = location.pathname.split("/").filter(Boolean)[0];
  const wantedBuilderPath = "echo-show-dash-builder";
  const legacyBuilderPath = "echo-show-html-dash-builder";
  if (urlPath === legacyBuilderPath) {
    try {
      const dashboards = await callWS({ type: "lovelace/dashboards/list" });
      if (!Array.isArray(dashboards)) return;
      if (!dashboards.some((item: any) => String(item.url_path) === wantedBuilderPath)) {
        const source = await callWS({ type: "lovelace/config", url_path: legacyBuilderPath });
        await callWS({ type: "lovelace/dashboards/create", url_path: wantedBuilderPath, title: "Echo Show Dash Builder", show_in_sidebar: true, require_admin: false });
        await callWS({ type: "lovelace/config/save", url_path: wantedBuilderPath, config: source });
      }
      const old = dashboards.find((item: any) => String(item.url_path) === legacyBuilderPath);
      if (old?.id) await callWS({ type: "lovelace/dashboards/delete", dashboard_id: old.id });
      location.assign(`/${wantedBuilderPath}/home`);
    } catch {
      // The manual move control remains available if this session cannot delete dashboards.
    }
    return;
  }
  if (urlPath !== wantedBuilderPath) return;
  const title = "Echo Show Dash Builder";
  try {
    const dashboards = await callWS({ type: "lovelace/dashboards/list" });
    const dashboard = Array.isArray(dashboards) ? dashboards.find((item: any) => String(item.url_path) === urlPath) : undefined;
    if (dashboard?.id && dashboard.title !== title) {
      await callWS({ type: "lovelace/dashboards/update", dashboard_id: dashboard.id, title, icon: dashboard.icon || null, show_in_sidebar: dashboard.show_in_sidebar !== false, require_admin: dashboard.require_admin === true });
    }
    const config = await callWS({ type: "lovelace/config", url_path: urlPath });
    if ((config?.strategy?.type === "custom:echo-show" || config?.strategy?.type === "custom:echo-show-editor") && (config.strategy.title !== title || config.strategy.type !== "custom:echo-show" || config.strategy.echo_managed !== false)) {
      await callWS({ type: "lovelace/config/save", url_path: urlPath, config: { strategy: { ...config.strategy, type: "custom:echo-show", title, echo_managed: false } } });
    }
  } catch {
    // The editor remains usable if the title can only be changed by an admin.
  }
}

export async function persistBuilderConfig(callWS: CallWS, location: BuilderLocation, config: any): Promise<void> {
  const masterUrlPath = location.pathname.split("/").filter(Boolean)[0];
  if (!masterUrlPath) throw new Error("Could not identify this builder dashboard to save the current setup.");
  const masterDashboard = await callWS({ type: "lovelace/config", url_path: masterUrlPath });
  if (masterDashboard?.strategy?.type !== "custom:echo-show" || masterDashboard.strategy.echo_managed) {
    throw new Error("This setup can only be saved from the Echo dashboard builder.");
  }
  await callWS({
    type: "lovelace/config/save",
    url_path: masterUrlPath,
    config: { strategy: { ...masterDashboard.strategy, ...config, echo_managed: false } },
  });
}

interface Maintenance {
  callWS: CallWS;
  location: BuilderLocation;
  builderPath: string;
  wantedBuilderPath: string;
  openBuilderDialog(options: {
    title: string;
    message: string;
    kind: "confirm";
    confirmLabel: string;
  }): Promise<boolean | string | undefined>;
  managedDashboards: ManagedDashboard[];
  readonly shadowRoot: ShadowRoot | null;
  render(): void;
}

export function bindDashboardMaintenance(root: ShadowRoot, editor: Maintenance) {
  const { callWS, location, builderPath, wantedBuilderPath, openBuilderDialog } = editor;
  root.querySelectorAll<HTMLButtonElement>("[data-delete-managed]").forEach((button) => button.addEventListener("click", async () => {
    const dashboard = editor.managedDashboards.find((item) => item.id === button.dataset.deleteManaged);
    if (!dashboard || await openBuilderDialog({ title: `Remove “${dashboard.title}”?`, message: `This removes the managed dashboard at ${dashboard.url_path}. It does not remove the Echo device.`, kind: "confirm", confirmLabel: "Remove dashboard" }) !== true) return;
    try {
      await callWS({ type: "lovelace/dashboards/delete", dashboard_id: dashboard.id });
      editor.managedDashboards = editor.managedDashboards.filter((item) => item.id !== dashboard.id);
      editor.render();
      const message = editor.shadowRoot?.querySelector<HTMLElement>("#managed-delete-status");
      if (message) message.textContent = `Removed “${dashboard.title}”.`;
    } catch (error) {
      const message = editor.shadowRoot?.querySelector<HTMLElement>("#managed-delete-status");
      if (message) message.textContent = `Could not remove “${dashboard.title}”: ${String(error)}`;
    }
  }));
  root.querySelector<HTMLButtonElement>("#move-builder-path")?.addEventListener("click", async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    const status = root.querySelector<HTMLElement>("#move-builder-status");
    button.disabled = true;
    if (status) status.textContent = "Moving the builder dashboard…";
    try {
      const dashboards = await callWS({ type: "lovelace/dashboards/list" });
      if (!Array.isArray(dashboards)) throw new Error("Home Assistant did not return the dashboard list.");
      if (dashboards.some((dashboard: any) => String(dashboard.url_path) === wantedBuilderPath)) throw new Error(`/${wantedBuilderPath} is already in use.`);
      const source = await callWS({ type: "lovelace/config", url_path: builderPath });
      await callWS({ type: "lovelace/dashboards/create", url_path: wantedBuilderPath, title: "Echo Show Dash Builder", show_in_sidebar: true, require_admin: false });
      await callWS({ type: "lovelace/config/save", url_path: wantedBuilderPath, config: source });
      const old = dashboards.find((dashboard: any) => String(dashboard.url_path) === builderPath);
      if (old?.id) await callWS({ type: "lovelace/dashboards/delete", dashboard_id: old.id });
      location.assign(`/${wantedBuilderPath}/home`);
    } catch (error) {
      if (status) status.textContent = `Could not move the builder address: ${String(error)}`;
      button.disabled = false;
    }
  });
}
