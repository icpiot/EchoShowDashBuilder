import type { EchoCardLibraryEntry } from "../card-library";
import { kioskModeSetting } from "../dashboard-strategy";
import type { EchoMenuConfig, EchoSavedDashboardProfile } from "../model/dashboard";
import type { EchoTarget, Hass, ManagedDashboard } from "./contracts";
import { escapeHtml } from "./fields";
import { selectedLovelaceCardIds } from "./menu-model";

export function deploymentReadiness(
  targets: EchoTarget[],
  hass: Hass | undefined,
  config: any,
  profileId: string,
  menuProfiles: EchoMenuConfig[],
) {
  const backendDashcastAvailable = Boolean(hass?.services?.echo_dash_builder?.deploy_dashcast);
  const selectedTarget = String(config.echo_target || "");
  const selectedProfileId = String(profileId || config.active_profile_id || "");
  const cardLibrary: EchoCardLibraryEntry[] = Array.isArray(config.card_library) ? config.card_library : [];
  const missingCards = cardLibrary.filter((card) => card.missing);
  const missingCardRows = missingCards.map((card) => {
    const menus = menuProfiles.filter((menu) => (menu.lovelace_card_ids || []).includes(card.id)).map((menu) => menu.label);
    return `<div class="missing-card-row"><div><strong>${escapeHtml(card.name || "Unnamed card")}</strong><small>Used in: ${escapeHtml(menus.length ? menus.join(", ") : "No menu")}</small></div><button type="button" data-remove-missing-card="${escapeHtml(card.id)}">Remove missing card</button></div>`;
  }).join("");
  const missingCardSection = missingCards.length ? `<section class="card-library-errors" role="alert" style="margin-top:14px;padding:12px;border:1px solid #e7a7a7;border-radius:8px;background:#fff7f7"><h5 style="margin:0 0 6px;color:#a12626">Missing cards</h5><p class="hint">These card references no longer have a saved card in the library. Removing one deletes its references from the menus listed below.</p>${missingCardRows}</section>` : "";
  const savedCardLibrary = `<div class="system-setup-card saved-card-library"><h4>Saved card library</h4><p class="hint">Cards are managed in the Custom Card Holder. Choose saved cards as tiles inside each menu’s Dash contents section.</p><div class="row"><button id="open-card-holder" type="button">Open Custom Card Holder</button><button id="sync-card-holder" type="button" ${config.card_holder_url_path ? "" : "disabled"}>Sync saved cards</button></div><div id="card-holder-status" class="hint" aria-live="polite"></div>${missingCardSection}</div>`;
  const dependencyIssues = [...selectedLovelaceCardIds(menuProfiles)].flatMap((id) => {
    const card = cardLibrary.find((entry) => entry.id === id);
    return card && !card.missing ? [] : [card ? `${card.name} (${card.card_type})` : id];
  });
  const readinessItems = [
    { label: "Dash selected", ok: Boolean(selectedProfileId) },
    { label: "Echo selected", ok: Boolean(selectedTarget) },
    { label: "Echo attach actions available", ok: Boolean((targets.find((target: any) => target.key === selectedTarget) as any)?.canAttach && (!backendDashcastAvailable || (targets.find((target: any) => target.key === selectedTarget) as any)?.hasServerService !== false)) },
    { label: "Menus configured", ok: menuProfiles.length > 0 },
    { label: "Card library ready", ok: dependencyIssues.length === 0 },
  ];
  const activeTarget: any = targets.find((target) => target.key === selectedTarget);
  const missingAttachActions = activeTarget ? [
    ...(activeTarget.hasServices === false && !activeTarget.canAttach ? [`esphome.${activeTarget.actionPrefix || activeTarget.key}_dashboard_path`, `esphome.${activeTarget.actionPrefix || activeTarget.key}_dashboard_show`] : []),
    ...(backendDashcastAvailable && activeTarget.hasServerService === false ? [`esphome.${activeTarget.actionPrefix || activeTarget.key}_dashboard_server`] : []),
  ] : [];
  const targetReady = Boolean(activeTarget?.canAttach && (!backendDashcastAvailable || activeTarget.hasServerService !== false));
  const canApplyDash = targetReady && Boolean(selectedProfileId) && dependencyIssues.length === 0;
  const selectedMode = "Streamed";
  const selectedIdle = config.echo_dashboard_when_idle === undefined
    ? Boolean(activeTarget && hass?.states[activeTarget.idle]?.state === "on")
    : Boolean(config.echo_dashboard_when_idle);
  const selectedKioskMode = kioskModeSetting(config.kiosk_mode, config.echo_managed ? "enabled" : "inherit");
  const presentationControlMarkup = (activeTarget?.presentationControls || []).map((control: any) => {
    const state = hass?.states?.[control.entity];
    const value = String(state?.state || "unknown");
    const isBoolean = control.domain === "switch";
    return `<div class="row"><label for="echo-control-${escapeHtml(control.key)}">${escapeHtml(control.label)}</label>${isBoolean ? `<input id="echo-control-${escapeHtml(control.key)}" type="checkbox" data-echo-control="${escapeHtml(control.entity)}" ${value === "on" ? "checked" : ""}>` : `<input id="echo-control-${escapeHtml(control.key)}" type="number" step="1" min="0" data-echo-control="${escapeHtml(control.entity)}" value="${escapeHtml(value === "unknown" || value === "unavailable" ? "" : value)}" placeholder="Unavailable">`}</div>`;
  }).join("");
  return {
    targets, selectedTarget, selectedProfileId, cardLibrary, savedCardLibrary,
    dependencyIssues, readinessItems, activeTarget, canApplyDash, selectedMode, selectedKioskMode,
    selectedIdle, backendDashcastAvailable, missingAttachActions, presentationControlMarkup,
  };
}

type Readiness = ReturnType<typeof deploymentReadiness>;

export function managedListMarkup(managedDashboards: ManagedDashboard[], managedDashboardsError: string, targets: EchoTarget[]) {
  return managedDashboards.length
    ? `<ul>${managedDashboards.map((dashboard) => `<li class="camera"><span>${escapeHtml(dashboard.title)}${dashboard.target ? ` — ${escapeHtml(targets.find((target) => target.key === dashboard.target)?.label || dashboard.target)}` : ""}</span><button type="button" data-delete-managed="${escapeHtml(dashboard.id)}">Remove</button></li>`).join("")}</ul>`
    : `<div class="hint">${managedDashboardsError ? `Could not load managed dashboards: ${escapeHtml(managedDashboardsError)}` : "Dashboards created here will appear in this list."}</div>`;
}

export function findManagedPreview(managedDashboards: ManagedDashboard[], selectedTarget: string) {
  return managedDashboards.find((dashboard) => dashboard.target === selectedTarget);
}

export function deploymentMarkup(
  view: Readiness,
  managedDashboardList: string,
  staleCameraRefs: string[],
  deploymentError: string,
  standardDashboards: Array<{ title: string; url_path: string }>,
  hass: Hass | undefined,
) {
  const {
    targets, selectedTarget, selectedProfileId, dependencyIssues, readinessItems,
    activeTarget, canApplyDash, selectedKioskMode, selectedIdle, backendDashcastAvailable,
    missingAttachActions, presentationControlMarkup,
  } = view;
  return `<div class="section" id="echo-deployment"><h3>Deployment</h3><div class="save-explainer">Save Dash stores this named Dash in the library. Apply Dash to Echo saves it, creates or replaces the selected Echo dashboard, and attaches it to that device.</div><div class="hint">Your setups are saved in this builder and previewed here. Applying one creates its Echo dashboard; the previous dashboard made here for that Echo is removed after the new one is attached. The builder stays available for editing and preview.</div>
        <div class="deployment-layout"><div class="deployment-settings-panel"><h4>Device &amp; presentation</h4>
        <div class="row"><label for="echo-target">Echo Show</label><select id="echo-target" size="${Math.min(Math.max(targets.length + 1, 2), 5)}">${targets.length ? `<option value="">Select a device</option>${targets.map((target: any) => { const ready = target.canAttach && (!backendDashcastAvailable || target.hasServerService !== false); return `<option value="${target.key}" ${target.key === selectedTarget ? "selected" : ""}>${escapeHtml(target.label)}${ready ? "" : " — setup needed"}</option>`; }).join("")}` : `<option value="">No TECHO5 devices discovered</option>`}</select></div>
        <div class="row"><label>Presentation</label><div class="fixed-setting" role="status">Streamed <span class="hint">(required for EchoShowDashBuilder)</span></div></div>
        <div class="row"><input id="echo-idle" type="checkbox" ${selectedIdle ? "checked" : ""}><label for="echo-idle">Dashboard when idle</label></div>${presentationControlMarkup}
        <div class="row"><label for="kiosk-mode">Kiosk on this Echo</label><select id="kiosk-mode"><option value="enabled" ${selectedKioskMode === "enabled" ? "selected" : ""}>Enabled</option><option value="disabled" ${selectedKioskMode === "disabled" ? "selected" : ""}>Disabled</option><option value="inherit" ${selectedKioskMode === "inherit" ? "selected" : ""}>Inherit</option></select></div><div class="hint">This setting is used only when applying this Dash to an Echo. It never changes the builder dashboard.</div></div><div class="dashcast-settings"><h4>DashCast connection</h4><div class="hint">DashCast server settings are managed centrally in <strong>Settings → Devices &amp; services → Echo Dash Builder</strong>. The server address and encrypted key are never edited or displayed in this Dash.</div>${backendDashcastAvailable ? `<div class="dashcast-backend-status" role="status">Central server profile available. Choose <strong>Streamed</strong> and save this Dash to use it.</div>` : `<div class="dashcast-backend-status" role="status">Central management is not loaded yet. Install or reload the Echo Dash Builder integration in Home Assistant, then reload this builder.</div>`}</div><div class="deployment-publish-panel"><h4>Readiness &amp; publish</h4><ul class="deployment-readiness">${readinessItems.map((item) => `<li class="${item.ok ? "ready" : "needs-attention"}">${item.ok ? "✓" : "!"} ${escapeHtml(item.label)}</li>`).join("")}</ul>
        <div class="row deployment-actions"><button id="save-profile" type="button" ${selectedProfileId ? "" : "disabled"}>Save Dash</button><button id="echo-create-dashboard" type="button" ${dependencyIssues.length ? 'aria-describedby="deployment-troubleshooting-title"' : ""} ${canApplyDash ? "" : "disabled"}>Apply Dash to Echo</button><div class="action-feedback hint" aria-live="polite"><span id="save-profile-status"></span><span id="echo-create-status"></span></div></div>
        <div class="save-explainer">Save Dash updates the selected Dash in the library. Apply Dash to Echo saves that Dash, then creates or replaces the selected Echo dashboard.</div></div><div class="deployment-history-panel deployment-history-inline"><div><strong>Deployment history</strong><div class="hint">Applying a new setup replaces the previous builder dashboard for that same Echo.</div></div>${managedDashboardList}<div id="managed-delete-status" class="hint" aria-live="polite"></div></div></div>
        ${dependencyIssues.length || staleCameraRefs.length || missingAttachActions.length || deploymentError ? `<section class="deployment-troubleshooting" aria-labelledby="deployment-troubleshooting-title"><h4 id="deployment-troubleshooting-title">Troubleshooting</h4>${deploymentError ? `<div class="troubleshooting-item" role="alert"><strong>Apply failed</strong><p>${escapeHtml(deploymentError)}</p></div>` : ""}${dependencyIssues.length ? `<div class="troubleshooting-item"><strong>Apply is blocked because this Dash uses missing cards</strong><ul>${dependencyIssues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul><p>Restore the listed cards in the Custom Card Holder, or replace their references in Menus &amp; Content. Then sync the card library.</p></div>` : ""}${staleCameraRefs.length ? `<p>These saved camera references are no longer registered in Home Assistant. They are excluded from the Echo layout, but their saved menu and camera settings remain until you remove them.</p><ul>${staleCameraRefs.map((entity) => `<li><code>${escapeHtml(entity)}</code></li>`).join("")}</ul><button type="button" id="remove-stale-cameras">Remove unavailable cameras</button><span id="stale-camera-status" class="hint" aria-live="polite"></span>` : ""}${missingAttachActions.length ? `<div class="troubleshooting-item"><strong>This Echo is discovered but not ready to attach</strong><p>Home Assistant is missing these live controls for this device:</p><ul>${missingAttachActions.map((action) => `<li><code>${escapeHtml(action)}</code></li>`).join("")}</ul><p>Update or reload this Echo’s ESPHome firmware/integration so the listed control is exposed, confirm the device is online, then reload this builder. Apply will enable when all required controls are available.</p></div>` : ""}</section>` : ""}
        <details class="menu-toggles"><summary>Apply a standard Home Assistant dashboard</summary><div class="hint">This assigns an existing dashboard without changing it or adding a kiosk override.</div><div class="row"><label>Dashboard <select id="standard-dashboard">${standardDashboards.map((dashboard) => `<option value="${escapeHtml(dashboard.title)}">${escapeHtml(dashboard.title)}</option>`).join("")}</select></label><button id="echo-apply-standard" type="button" ${activeTarget ? "" : "disabled"}>Apply standard dashboard</button></div><div id="standard-dashboard-status" class="hint" aria-live="polite"></div></details>
        <div class="hint">Current assignment: ${activeTarget ? `${String(hass?.states[activeTarget.dashboard]?.state || "unknown")} / ${String(hass?.states[activeTarget.dashboardToShow]?.state || "unknown")} / idle ${String(hass?.states[activeTarget.idle]?.state || "unknown")}` : "Select a device to read its current settings."}</div>
      </div>`;
}

export function decorateDeployment(
  root: ShadowRoot,
  { activeTarget, selectedProfileId, selectedMode }: Readiness,
  savedProfiles: EchoSavedDashboardProfile[],
  menuProfiles: EchoMenuConfig[],
  managedPreview: ManagedDashboard | undefined,
) {
  // Deployment panels are grouped into independent left/right stacks so a
  // tall readiness panel cannot create a blank gap in the history column.
  const deploymentHeading = root.querySelector<HTMLElement>("#echo-deployment h3");
  if (deploymentHeading) deploymentHeading.textContent = "Deployment";
  root.querySelector<HTMLElement>(".deployment-publish-panel")?.insertAdjacentHTML("beforebegin", `<aside class="deployment-preview-panel deployment-context-panel"><div class="panel-heading"><div><span class="eyebrow">DEPLOYMENT CONTEXT</span><h4>${escapeHtml(activeTarget?.label || "No Echo selected")}</h4></div></div><dl class="deployment-context-list"><div><dt>Saved Dash</dt><dd>${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "None selected")}</dd></div><div><dt>Presentation</dt><dd>${escapeHtml(selectedMode)}</dd></div><div><dt>Applied dashboard</dt><dd>${managedPreview ? "Available" : "Not applied yet"}</dd></div></dl>${managedPreview ? `<button type="button" id="open-applied-preview" data-dashboard-path="/${escapeHtml(managedPreview.url_path)}/home">Open applied dashboard</button>` : `<p class="hint">Apply this Dash to create or replace the managed Echo dashboard.</p>`}</aside>`);
  const deploymentLayout = root.querySelector<HTMLElement>(".deployment-layout");
  if (deploymentLayout && !deploymentLayout.querySelector(".deployment-column")) {
    const left = document.createElement("div"); left.className = "deployment-column deployment-column-left";
    const right = document.createElement("div"); right.className = "deployment-column deployment-column-right";
    [".deployment-context-panel", ".deployment-settings-panel", ".deployment-history-inline"].forEach((selector) => { const panel = deploymentLayout.querySelector<HTMLElement>(selector); if (panel) left.appendChild(panel); });
    [".dashcast-settings", ".deployment-publish-panel"].forEach((selector) => { const panel = deploymentLayout.querySelector<HTMLElement>(selector); if (panel) right.appendChild(panel); });
    deploymentLayout.replaceChildren(left, right);
    const standardDetails = root.querySelector<HTMLDetailsElement>("#echo-apply-standard")?.closest("details");
    const standardAssignment = standardDetails?.nextElementSibling instanceof HTMLElement && standardDetails.nextElementSibling.classList.contains("hint")
      ? standardDetails.nextElementSibling : null;
    if (standardDetails && standardAssignment) {
      const standardPanel = document.createElement("section");
      standardPanel.className = "deployment-history-panel deployment-standard-panel";
      standardPanel.append(standardDetails, standardAssignment);
      left.insertBefore(standardPanel, left.querySelector(".deployment-settings-panel"));
    }
  }
  root.querySelector<HTMLElement>(".deployment-readiness")?.insertAdjacentHTML("afterend", `<div class="publish-summary"><strong>Publish summary</strong><dl><div><dt>Saved Dash</dt><dd>${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "None selected")}</dd></div><div><dt>Target Echo</dt><dd>${escapeHtml(activeTarget?.label || "None selected")}</dd></div><div><dt>Menus</dt><dd>${menuProfiles.length}</dd></div><div><dt>Device dashboard</dt><dd>${managedPreview ? "Replace current builder dashboard" : "Create new dashboard"}</dd></div></dl></div>`);
}
