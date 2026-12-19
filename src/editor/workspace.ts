// The workspace controller intentionally receives the editor's broad render context.
// Keep the boundary structural so the incumbent interpolation and callback order stay intact.
// @ts-nocheck
import type { EchoMenuConfig, EchoSavedDashboardProfile } from "../model/dashboard";
import { escapeHtml } from "./fields";
import { MAX_CONTENT_GRID_ROWS } from "../grid-size";

interface WorkspaceContext {
  [key: string]: any;
}
export function workspaceMarkup(context: WorkspaceContext): string {
  const { builderPath, wantedBuilderPath, loadedBuildId, foundationCss, workspaceCss, precedenceCss,
    menuWorkspaceList, savedProfiles, selectedProfileId, activeTarget, readinessItems, dependencyIssues,
    sectionNavCollapsed,
    libraryMarkup, dialogMarkup, menuContentMarkup, menuProfiles, menuMarkup, setupMarkup, fields,
    savedCardLibrary, detectionEditors, headerMarkup, header, actionLibrary, deploymentMarkup,
    deployment, managedDashboardList, staleCameraRefs, hass, deploymentError, standardDashboards } = context;
  return `<style>${foundationCss}${workspaceCss}${precedenceCss}
      </style>
      <nav class="section-nav${sectionNavCollapsed ? " collapsed" : ""}" aria-label="Builder workspace"><button type="button" class="section-nav-toggle" data-toggle-section-nav aria-expanded="${!sectionNavCollapsed}" aria-label="${sectionNavCollapsed ? "Expand" : "Collapse"} workspace navigation"><ha-icon icon="${sectionNavCollapsed ? "mdi:menu" : "mdi:menu-open"}"></ha-icon></button><div class="dash-apply-context" aria-label="Dash being applied"><small>Dash being applied</small><strong>${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "No Dash selected")}</strong><span>${escapeHtml(activeTarget?.label || "No Echo selected")}</span></div><button type="button" data-section-target="overview"><span class="section-nav-icon">⌂</span><span class="section-nav-label">Overview</span></button><button type="button" data-section-target="menus"><span class="section-nav-icon">▦</span><span class="section-nav-label">Menus &amp; Content</span></button><button type="button" data-section-target="controls"><span class="section-nav-icon">⚙</span><span class="section-nav-label">Menu Bar</span></button><button type="button" data-section-target="system-setup" aria-label="System Setup" title="System Setup"><span class="section-nav-icon">⚒</span><span class="section-nav-label">System Setup</span></button><button type="button" data-section-target="deployment"><span class="section-nav-icon">▣</span><span class="section-nav-label">Deployment</span></button></nav><div class="sidebar-menu-panel" hidden>${menuWorkspaceList}</div>
      <div class="section quick-start" id="quick-start"><h3>Overview</h3><div class="hint">Choose a saved Dash, arrange its menus and controls, then apply it to an Echo.</div><ol class="quick-steps"><li><button type="button" data-section-target="overview">Choose or add a Dash</button></li><li><button type="button" data-section-target="menus">Choose menus, entities and navigation</button></li><li><button type="button" data-section-target="controls">Add clock, temperature or actions</button></li><li><button type="button" data-section-target="deployment">Save and apply to one Echo</button></li></ol><div class="readiness-grid">${readinessItems.map((item) => `<span class="readiness ${item.ok ? "ready" : "needs-attention"}">${item.ok ? "✓" : "!"} ${escapeHtml(item.label)}</span>`).join("")}</div>${dependencyIssues.length ? `<div class="dependency-warning"><strong>Missing card dependencies:</strong> ${escapeHtml(dependencyIssues.join(", "))}. Sync the Content Library after installing those cards before applying this Dash.</div>` : `<div class="hint readiness-ok">No missing card dependencies detected.</div>`}</div>
      ${builderPath !== wantedBuilderPath ? `<div class="section"><h3>Builder dashboard address</h3><div class="hint">Move this master builder to /${wantedBuilderPath}. Its saved setups and preview are kept; Echo dashboards are not changed.</div><button id="move-builder-path" type="button">Use builder address</button><div id="move-builder-status" class="hint" aria-live="polite"></div></div>` : ""}
      ${libraryMarkup(savedProfiles, selectedProfileId)}
      ${dialogMarkup}
      ${menuContentMarkup(menuProfiles, menuWorkspaceList, menuMarkup)}
      ${setupMarkup(fields, savedCardLibrary, detectionEditors)}
      ${headerMarkup(header, actionLibrary)}
      ${deploymentMarkup(deployment, managedDashboardList, staleCameraRefs, deploymentError, standardDashboards, hass)}
      `;

}

export function insertAppHeader(root: ShadowRoot, context: WorkspaceContext): void {
  const { owner, loadedBuildId, savedProfiles, selectedProfileId } = context;
    root.querySelector(".section-nav")?.insertAdjacentHTML("beforebegin", `<header class="builder-app-header"><div class="brand-mark" aria-hidden="true"><span></span><span></span></div><div class="brand-copy"><strong>Echo Dash Builder</strong><small>Dashboard workspace · cache ${escapeHtml(loadedBuildId)}</small></div><div class="header-spacer"></div><span class="header-dash-name">${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Choose a Dash")}</span><button type="button" id="header-save-profile" ${selectedProfileId ? "" : "disabled"}>Save Draft</button><button type="button" data-section-target="menus">Edit menus</button><button type="button" data-section-target="deployment" class="primary-action">Review deployment <span aria-hidden="true">↗</span></button></header>`);

}

export function decorateOverview(root: ShadowRoot, context: WorkspaceContext): void {
  const { owner, savedProfiles, selectedProfileId, activeTarget, menuProfiles, menuToggles,
    menuStatuses, dependencyIssues, selectedTarget, selectedMode, selectedKioskMode, managedPreview,
    escapeHtml, tileCountLabel } = context;
    const overview = root.querySelector<HTMLElement>("#quick-start");
    overview?.querySelector(".overview-hero")?.remove();
    if (overview && !overview.querySelector(".overview-cards")) {
      overview.insertAdjacentHTML("afterbegin", `<div class="overview-cards" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:8px 0 14px"><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Dash</span><strong style="display:block;margin-top:4px">${escapeHtml(savedProfiles.find((profile: any) => profile.id === selectedProfileId)?.name || "Not selected")}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Echo target</span><strong style="display:block;margin-top:4px">${escapeHtml(activeTarget?.label || "Not selected")}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Menus</span><strong style="display:block;margin-top:4px">${menuProfiles.length}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Controls &amp; status</span><strong style="display:block;margin-top:4px">${menuToggles.length + menuStatuses.length}</strong></div><div class="overview-card" style="padding:10px;border:1px solid var(--builder-line);border-radius:8px"><span>Deployment</span><strong style="display:block;margin-top:4px">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready" : "Needs setup"}</strong></div></div>`);
      overview.insertAdjacentHTML("beforeend", `<div class="overview-panels"><div class="overview-panel"><div class="overview-panel-heading"><h4>Dashboard structure</h4><button type="button" data-section-target="menus">Edit menus</button></div>${menuProfiles.length ? `<ul>${menuProfiles.map((menu, index) => `<li><span>${index + 1}. ${escapeHtml(menu.label)}</span><small>${menu.action === "navigate" ? "Navigation" : tileCountLabel((menu.cameras?.length || 0) + (menu.lights?.length || 0) + (menu.temperatures?.length || 0) + (menu.lovelace_card_ids?.length || 0))}</small></li>`).join("")}</ul>` : `<p class="hint">No menus configured yet.</p>`}</div><div class="overview-panel"><div class="overview-panel-heading"><h4>Controls &amp; status</h4><button type="button" data-section-target="controls">Manage</button></div><ul><li><span>Menu-bar toggles</span><small>${menuToggles.length}</small></li><li><span>Status displays</span><small>${menuStatuses.length}</small></li></ul></div></div>`);
      overview.querySelectorAll<HTMLElement>(".overview-cards, .overview-card, .overview-card strong").forEach((item) => item.removeAttribute("style"));
      overview.insertAdjacentHTML("afterbegin", `<div class="overview-hero"><div><h2>Overview</h2><p class="overview-hero-dash">${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Build your Echo dashboard")}</p><p>${escapeHtml(activeTarget?.label || "No Echo selected")} · ${menuProfiles.length} menus · ${menuToggles.length + menuStatuses.length} controls and status displays</p></div><span class="hero-state ${selectedProfileId && selectedTarget && !dependencyIssues.length ? "ready" : "draft"}">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready to apply" : "Setup in progress"}</span></div>`);
      const quickSteps = overview.querySelector<HTMLElement>(".quick-steps");
      if (quickSteps) quickSteps.innerHTML = [
        ["Choose Dash", "overview", Boolean(selectedProfileId)],
        ["Add menus & content", "menus", menuProfiles.length > 0],
        ["Set controls", "controls", menuToggles.length + menuStatuses.length > 0],
        ["Assign Echo", "deployment", Boolean(selectedTarget)],
        ["Apply to Echo", "deployment", Boolean(managedPreview)],
      ].map(([label, page, complete]) => `<li class="${complete ? "complete" : ""}"><button type="button" data-section-target="${page}">${label}</button></li>`).join("");
      const main = document.createElement("div");
      main.className = "overview-main";
      while (overview.firstChild) main.appendChild(overview.firstChild);
      overview.appendChild(main);
      overview.insertAdjacentHTML("beforeend", `<aside class="overview-rail"><div class="rail-card"><div class="panel-heading"><div><span class="eyebrow">DEVICE</span><h4>Device &amp; presentation</h4></div></div><dl><div><dt>Echo assignment</dt><dd>${escapeHtml(activeTarget?.label || "No device selected")}</dd></div><div><dt>Presentation</dt><dd>${escapeHtml(selectedMode)}</dd></div><div><dt>Kiosk mode</dt><dd>${escapeHtml(selectedKioskMode)}</dd></div></dl><button type="button" data-section-target="deployment">Configure device →</button></div><div class="rail-card"><div class="panel-heading"><div><span class="eyebrow">PUBLISH</span><h4>Publish status</h4></div></div><div class="rail-status ${selectedProfileId && selectedTarget && !dependencyIssues.length ? "ready" : "draft"}">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready to apply" : "Needs setup"}</div><p>${!selectedProfileId || !selectedTarget ? "Choose a Dash and Echo to prepare a deployment." : dependencyIssues.length ? "Resolve the missing card references before applying this Dash." : "Your saved Dash can be applied to the selected Echo."}</p><button type="button" data-section-target="deployment">Review deployment →</button></div></aside>`);
    }
    if (overview && !overview.querySelector(".overview-hero")) overview.insertAdjacentHTML("afterbegin", `<div class="overview-hero"><div><h2>Overview</h2><p class="overview-hero-dash">${escapeHtml(savedProfiles.find((profile) => profile.id === selectedProfileId)?.name || "Build your Echo dashboard")}</p><p>${escapeHtml(activeTarget?.label || "No Echo selected")} · ${menuProfiles.length} menus · ${menuToggles.length + menuStatuses.length} controls and status displays</p></div><span class="hero-state ${selectedProfileId && selectedTarget && !dependencyIssues.length ? "ready" : "draft"}">${selectedProfileId && selectedTarget && !dependencyIssues.length ? "Ready to apply" : "Setup in progress"}</span></div>`);
    root.querySelector<HTMLElement>("#setup-library h3")?.insertAdjacentHTML("afterend", `<div class="dash-library-grid">${savedProfiles.map((profile) => `<button type="button" data-profile-tile="${escapeHtml(profile.id)}" class="dash-library-tile ${profile.id === selectedProfileId ? "current" : ""}"><span class="dash-tile-icon">▣</span><strong>${escapeHtml(profile.name)}</strong>${profile.id === selectedProfileId ? `<small>Current</small>` : ""}</button>`).join("")}<button type="button" id="new-dash-tile" class="dash-library-tile add-tile"><span>＋</span><strong>New Dash</strong></button></div>`);

}

export function bindWorkspace(root: ShadowRoot, context: WorkspaceContext): (page: string, scroll?: boolean) => void {
  const { owner, appliedMenuBarDashboard, selectedTarget, menuBarLayoutKey, menuBarTroubleshooting,
    callWS, render, localDashboardPath, setLastWorkspacePage, getSectionNavCollapsed, setSectionNavCollapsed,
    menuProfiles, menuPreviewMarkup, extendPreviewColumnOptions, scalePreviewScreens, previewResizeObserver,
    mountRuntimePreview } = context;
    const pageSections: Record<string, string[]> = {
      overview: ["quick-start", "setup-library"],
      menus: ["dashboard-content"],
      "system-setup": ["system-setup"],
      controls: ["menu-controls"],
      deployment: ["echo-deployment"],
    };
    const selectPage = (page: string, scroll = false) => {
      if (!pageSections[page]) return;
      owner.activeWorkspacePage = page;
      setLastWorkspacePage(page);
      root.querySelectorAll<HTMLElement>(".section").forEach((section) => {
        const isManaged = Boolean(section.querySelector("#managed-delete-status"));
        const isAddress = Boolean(section.querySelector("#move-builder-path"));
        section.hidden = !(pageSections[page].includes(section.id) ||
          (page === "deployment" && isManaged) ||
          (page === "overview" && isAddress));
      });
      const sidebarMenus = root.querySelector<HTMLElement>(".sidebar-menu-panel");
      if (sidebarMenus) sidebarMenus.hidden = page !== "menus";
      // Clear every navigation state before applying the single current page.
      // Several sections contain shortcut buttons with the same data attribute;
      // leaving their state behind makes the sidebar show multiple active rails
      // after a page switch.
      root.querySelectorAll<HTMLButtonElement>("[data-section-target]").forEach((item) => {
        item.classList.remove("active");
        item.removeAttribute("aria-current");
      });
      root.querySelectorAll<HTMLButtonElement>(".section-nav [data-section-target]").forEach((item) => {
        if (item.dataset.sectionTarget === page) {
          item.classList.add("active");
          item.setAttribute("aria-current", "page");
        }
      });
      if (scroll) {
        const target = root.querySelector<HTMLElement>(`#${pageSections[page][0]}`);
        const headerHeight = root.querySelector<HTMLElement>(".builder-app-header")?.getBoundingClientRect().height || 0;
        if (target) {
          const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerHeight - 12);
          window.scrollTo({ top, behavior: "auto" });
        }
      }
      if (scroll && page === "controls" && appliedMenuBarDashboard) {
        const warning = root.querySelector<HTMLElement>("[data-menu-bar-deployment]");
        void owner.callWS({ type: "lovelace/config", url_path: appliedMenuBarDashboard.url_path }).then((dashboard) => {
          const strategy = dashboard?.strategy;
          if (warning?.isConnected && strategy?.type === "custom:echo-show" && strategy.echo_managed === true && strategy.echo_target === selectedTarget) {
            appliedMenuBarDashboard.menuBarKey = menuBarLayoutKey(strategy);
            warning.innerHTML = menuBarTroubleshooting(appliedMenuBarDashboard.menuBarKey);
          }
        }).catch(() => { if (warning?.isConnected) warning.replaceChildren(); });
      }
    };
    root.querySelectorAll<HTMLButtonElement>("[data-section-target]").forEach((button) => button.addEventListener("click", () => selectPage(button.dataset.sectionTarget || "", true)));
    root.querySelector<HTMLButtonElement>("[data-toggle-section-nav]")?.addEventListener("click", () => {
      setSectionNavCollapsed(!getSectionNavCollapsed());
      owner.render();
    });
    root.querySelector<HTMLButtonElement>("#header-save-profile")?.addEventListener("click", () => root.querySelector<HTMLButtonElement>("#save-profile")?.click());
    root.querySelectorAll("#dashboard-content, #menu-controls").forEach((section) => section.addEventListener("click", (event) => {
      const target = event.target as Element;
      if (target.closest("[data-preview-save-draft]")) root.querySelector<HTMLButtonElement>("#save-profile")?.click();
      if (target.closest("[data-review-menu-bar-deployment]")) selectPage("deployment", true);
    }));
    root.querySelectorAll<HTMLButtonElement>("[data-profile-tile]").forEach((button) => button.addEventListener("click", () => {
      const select = root.querySelector<HTMLSelectElement>("#saved-profile");
      if (select) { select.value = button.dataset.profileTile || ""; select.dispatchEvent(new Event("change", { bubbles: true })); }
    }));
    root.querySelector<HTMLButtonElement>("#new-dash-tile")?.addEventListener("click", () => root.querySelector<HTMLButtonElement>("#add-profile")?.click());
    root.querySelector<HTMLButtonElement>("#open-applied-preview")?.addEventListener("click", (event) => {
      const path = localDashboardPath((event.currentTarget as HTMLButtonElement).dataset.dashboardPath);
      if (path) window.open(path, "_blank", "noopener");
    });
    root.querySelectorAll<HTMLButtonElement>("[data-menu-focus]").forEach((button) => button.addEventListener("click", () => {
      const card = root.querySelector<HTMLDetailsElement>(`[data-menu-card="${CSS.escape(button.dataset.menuFocus || "")}"]`);
      owner.selectedMenuId = button.dataset.menuFocus || "";
      owner.rememberSelectedMenu();
      root.querySelectorAll<HTMLButtonElement>("[data-menu-focus]").forEach((item) => {
        item.classList.toggle("selected", item === button);
        if (item === button) item.setAttribute("aria-current", "true");
        else item.removeAttribute("aria-current");
      });
      const preview = root.querySelector<HTMLElement>("[data-menu-preview]");
      const currentMenu = owner.config.menus?.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId) || menuProfiles.find((menu) => menu.id === owner.selectedMenuId);
      if (preview) {
        preview.innerHTML = menuPreviewMarkup(currentMenu);
        extendPreviewColumnOptions(preview);
        scalePreviewScreens(preview);
        preview.querySelectorAll<HTMLElement>(".echo-preview-screen").forEach((screen) => previewResizeObserver.observe(screen));
        preview.querySelectorAll<HTMLSelectElement>("[data-preview-columns], [data-preview-rows], [data-preview-content-overflow], [data-preview-layout-mode]").forEach((input) => input.addEventListener("change", () => {
          const changedColumns = input.matches("[data-preview-columns]") ? Math.max(0, Math.min(10, Number(input.value) || 0)) : undefined;
          const changedRows = input.matches("[data-preview-rows]") ? Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(input.value) || 0)) : undefined;
          owner.emitCurrentConfig();
          const current = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
          if (!current) return;
          if (changedColumns !== undefined) current.columns = changedColumns || undefined;
          if (changedRows !== undefined) current.rows = changedRows || undefined;
          void mountRuntimePreview(current);
        }));
        void mountRuntimePreview(currentMenu);
      }
      const selectedHeading = root.querySelector<HTMLElement>("[data-selected-menu-heading] h4");
      if (selectedHeading) selectedHeading.textContent = currentMenu?.label || "Choose a menu";
      root.querySelectorAll<HTMLDetailsElement>("[data-menu-card]").forEach((item) => {
        item.hidden = item !== card;
        if (item !== card) item.open = false;
      });
      root.querySelectorAll<HTMLElement>(".menu-preview-panel .visual-layout").forEach((layout) => {
        layout.hidden = layout.dataset.menuOwner !== (card?.dataset.menuCard || "");
      });
      if (card) { card.open = true; card.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }));

  return selectPage;
}

