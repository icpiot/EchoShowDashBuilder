import { createLivePreview } from "./editor/live-preview";
import { bindPreviewDevicePreset, bindPreviewSizing } from "./editor/preview-controls";
import { bindWorkspace, decorateOverview, insertAppHeader, workspaceMarkup } from "./editor/workspace";
import { bindCameraActions, bindDetectionChanges, bindOverlay, bindStaleCameras } from "./editor/camera-actions";
import { bindCameraLayout, bindVisualCards } from "./editor/legacy-layout";
import {
  bindInclusion, bindMenuBasics, bindMenuList, bindMenuOrdering, bindMenuUpdates, rememberOpenPickers,
} from "./editor/menu-actions";
import { bindIconPickers, loadMdiIconNames, type IconCache } from "./editor/icons";
import { arrangeMenuPanels, markSelectedMenu, menuContentMarkup, menuEditors, menuStructure } from "./editor/menu-view";
import {
  PREVIEW_WIDTH, PREVIEW_CONTENT_HEIGHT, PREVIEW_PRESETS, type PreviewPreset,
  previewFrame, extendPreviewColumnOptions, preparePreviewRows, appendPreviewSettingsStyle,
} from "./editor/preview-frame";
import { cameraFields, detectionMarkup, setupMarkup } from "./editor/camera-fields";
import { bindManagedApply } from "./editor/apply";
import { bindConnectionFields, bindTargetAndStandard } from "./editor/presentation";
import { bindDashboardMaintenance, ensureBuilderTitle, persistBuilderConfig } from "./editor/builder-storage";
import { editorEntities, listAreas, listDestinations, scanManaged, targets } from "./editor/discovery";
import { headerChoices, headerMarkup, headerModel } from "./editor/header-view";
import { bindHeaderCanvas, bindStatusControls, bindToggleControls, mountHeaderDefaults } from "./editor/header-controls";
import { localDashboardPath } from "./dashboard-strategy";
import type {
  EchoDashboardConfig,
  EchoMenuConfig,
  EchoMenuToggleConfig,
  EchoSavedDashboardProfile,
} from "./model/dashboard";
import { decorateDeployment, deploymentMarkup, deploymentReadiness, findManagedPreview, managedListMarkup } from "./editor/deployment-view";
import { bindHolderActions, resolveLovelaceCards } from "./editor/card-holder";
import { cameraWallLayout } from "./camera-wall-layout";
import { MAX_CONTENT_GRID_ROWS } from "./grid-size";
import { menuBarLayoutKey } from "./menu-bar-grid";
import {
  menuTileLayoutMode,
  migrateMenuLayoutModes,
} from "./editor/menu-model";
import { dashSettings } from "./editor/profile-model";
import { dialogMarkup } from "./editor/dialog";
import { bindProfileActions, libraryMarkup } from "./editor/profiles";
import { readCurrentConfig, readMenuProfiles as readMenuProfilesFromForm } from "./editor/read-draft";
import { foundationCss } from "./editor/styles/foundation";
import { workspaceCss } from "./editor/styles/workspace";
import { precedenceCss } from "./editor/styles/precedence";
import type { DashboardDestination, EchoTarget, Hass, ManagedDashboard } from "./editor/contracts";
import {
  escapeHtml,
  tileCountLabel,
} from "./editor/fields";

class EchoShowEditor extends HTMLElement {
  private hostResizeObserver?: ResizeObserver;
  private readonly handleViewportResize = () => {
    if (this.isConnected && this.shadowRoot?.querySelector("[data-menu-card]")) this.render();
  };
  private static lastWorkspacePage = "overview";
  private static sectionNavCollapsed = false;
  private static openMenuPickers: Record<string, Record<string, boolean>> = {};
  private static openMenuCards: Record<string, boolean> = {};
  private static openCameraSettings: Record<string, boolean> = {};
  private config: any = {};
  private _hass?: Hass;
  private managedDashboards: ManagedDashboard[] = [];
  private managedDashboardsLoaded = false;
  private managedDashboardsLoading = false;
  private managedDashboardsError = "";
  private deploymentError = "";
  private dashboardDestinations: DashboardDestination[] = [{ path: "/lovelace/0", label: "Overview — /lovelace/0" }];
  private standardDashboards: Array<{ title: string; url_path: string }> = [{ title: "Overview", url_path: "lovelace" }];
  private dashboardDestinationsLoaded = false;
  private dashboardDestinationsLoading = false;
  private dashboardDestinationsError = "";
  private areas: Array<{ area_id: string; name: string }> = [];
  private entityAreas: Record<string, string> = {};
  private areaRegistryLoaded = false;
  private areaRegistryLoading = false;
  private areaRegistryError = "";
  private menuAreaFilters: Record<string, string> = {};
  private selectedProfileId = "";
  private readonly iconCache: IconCache = { mdiIconNames: [] };
  private builderTitleChecked = false;
  private hasUnsavedChanges = false;
  private savingDraft = false;
  private activeWorkspacePage = EchoShowEditor.lastWorkspacePage;
  private selectedMenuId = "";
  // Preview-only choice. It is intentionally not part of EchoDashboardConfig
  // so changing the visual reference device can never alter a saved Dash.
  private previewPreset: PreviewPreset = "all";
  private menuSelectionKey(profileId: string) { return `echo-show-builder:selected-menu:${window.location.pathname}:${profileId}`; }
  private rememberSelectedMenu() {
    const profileId = String(this.selectedProfileId || this.config.active_profile_id || "");
    if (!profileId || !this.selectedMenuId) return;
    try { window.sessionStorage.setItem(this.menuSelectionKey(profileId), this.selectedMenuId); } catch { /* Session storage may be unavailable. */ }
  }
  /** Prevent Home Assistant's echo of a normal Save Dash from redrawing this editor. */
  private preserveEditorOnNextConfig = false;
  setConfig(config: any) {
    const masterBuilder = window.location.pathname.split("/").filter(Boolean)[0] === "echo-show-dash-builder";
    // Home Assistant can echo a partial card config while the standalone
    // builder is changing its editor-only selection.  Never let that partial
    // echo erase the durable Dash library.  An explicit empty array remains a
    // valid intentional delete-all operation.
    if (masterBuilder && Array.isArray(this.config?.saved_profiles) && this.config.saved_profiles.length > 0 && !Array.isArray(config?.saved_profiles)) return;
    const preserveEditor = this.preserveEditorOnNextConfig;
    this.preserveEditorOnNextConfig = false;
    this.config = migrateMenuLayoutModes({ ...config });
    if (!this.selectedProfileId && this.config.active_profile_id) this.selectedProfileId = String(this.config.active_profile_id);
    this.hasUnsavedChanges = false;
    if (!preserveEditor) this.render();
  }
  getCurrentConfig(): any {
    return readCurrentConfig(this.shadowRoot, this.config);
  }
  getConfigForSave(): any {
    const config = this.getCurrentConfig();
    const previous = (this.config.saved_profiles || []).find((profile: EchoSavedDashboardProfile) => profile.id === this.selectedProfileId);
    if (!previous) return config;
    const profile: EchoSavedDashboardProfile = {
      ...previous,
      menus: config.menus || [],
      settings: dashSettings(config),
    };
    return {
      ...config,
      saved_profiles: [...(this.config.saved_profiles || []).filter((item: any) => item.id !== profile.id), profile],
      active_profile_id: profile.id,
    };
  }
  set hass(value: Hass) {
    const firstHass = !this._hass;
    this._hass = value;
    if (firstHass && !this.shadowRoot?.querySelector("[data-menu-card]")) this.render();
    if (!this.managedDashboardsLoaded && !this.managedDashboardsLoading) void this.loadManagedDashboards();
    if (!this.dashboardDestinationsLoaded && !this.dashboardDestinationsLoading) void this.loadDashboardDestinations();
    if (!this.areaRegistryLoaded && !this.areaRegistryLoading) void this.loadAreaRegistry();
    if (!this.builderTitleChecked) void this.ensureBuilderTitle();
  }
  connectedCallback() {
    this.render();
    window.addEventListener("resize", this.handleViewportResize);
    this.hostResizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width || this.getBoundingClientRect().width;
      this.classList.toggle("embedded-community", width > 0 && width < 760);
    });
    this.hostResizeObserver?.observe(this);
  }
  disconnectedCallback() { window.removeEventListener("resize", this.handleViewportResize); this.hostResizeObserver?.disconnect(); this.hostResizeObserver = undefined; }
  private emit(patch: Record<string, unknown>, rerender = true) {
    this.config = migrateMenuLayoutModes({ ...this.config, ...patch });
    this.hasUnsavedChanges = true;
    // When rendered as the master builder page, persistence is handled by the
    // builder's own WebSocket save. Sending Home Assistant's editor event here
    // makes it try to reinterpret this card as a dashboard strategy.
    const masterBuilder = window.location.pathname.split("/").filter(Boolean)[0] === "echo-show-dash-builder";
    if (!this.config.builder_standalone && !masterBuilder) this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: this.config } }));
    if (rerender) this.render();
  }
  private emitCurrentConfig() {
    this.config = this.getCurrentConfig();
    this.hasUnsavedChanges = true;
    const masterBuilder = window.location.pathname.split("/").filter(Boolean)[0] === "echo-show-dash-builder";
    if (!this.config.builder_standalone && !masterBuilder) this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: this.config } }));
  }
  private callWS(message: Record<string, unknown>): Promise<any> {
    if (this._hass?.callWS) return this._hass.callWS(message);
    if (this._hass?.connection?.sendMessagePromise) return this._hass.connection.sendMessagePromise(message);
    return Promise.reject(new Error("Home Assistant dashboard management is unavailable."));
  }
  private ensureBuilderTitle() {
    this.builderTitleChecked = true;
    return ensureBuilderTitle((message) => this.callWS(message), window.location);
  }
  private persistBuilderConfig(config: any): Promise<void> {
    return persistBuilderConfig((message) => this.callWS(message), window.location, config);
  }
  private loadManagedDashboards() {
    this.managedDashboardsLoading = true;
    return scanManaged((message) => this.callWS(message), (result) => {
      if (result.ok) {
        this.managedDashboards = result.value;
        this.managedDashboardsLoaded = true;
        this.managedDashboardsError = "";
      } else {
        this.managedDashboardsError = String(result.error);
      }
      this.managedDashboardsLoading = false;
      this.render();
    });
  }
  private loadDashboardDestinations() {
    this.dashboardDestinationsLoading = true;
    return listDestinations(
      (message) => this.callWS(message),
      (items) => { this.standardDashboards = items; },
      (result) => {
        if (result.ok) {
          this.dashboardDestinations = result.value;
          this.dashboardDestinationsError = "";
        } else {
          this.dashboardDestinationsError = String(result.error);
        }
        this.dashboardDestinationsLoading = false;
        this.dashboardDestinationsLoaded = true;
        this.render();
      },
    );
  }
  private loadAreaRegistry() {
    this.areaRegistryLoading = true;
    return listAreas((message) => this.callWS(message), (result) => {
      if (result.ok) {
        this.areas = result.value.areas;
        this.entityAreas = result.value.entityAreas;
        this.areaRegistryLoaded = true;
        this.areaRegistryError = "";
      } else {
        this.areaRegistryError = String(result.error);
      }
      this.areaRegistryLoading = false;
      this.render();
    });
  }
  private targets(): EchoTarget[] {
    return targets(this._hass);
  }
  private render() {
    const owner = this;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const root = this.shadowRoot!;
    const currentConfig = this.getCurrentConfig();
    root.querySelectorAll<HTMLElement>("[data-menu-card]").forEach((card) => {
      const id = card.dataset.menuCard || "";
      EchoShowEditor.openMenuCards[id] = card.hasAttribute("open");
      EchoShowEditor.openMenuPickers[id] = Object.fromEntries(Array.from(card.querySelectorAll<HTMLDetailsElement>("details.content-picker[data-menu-picker]"), (picker) => [picker.dataset.menuPicker || "", picker.open]));
      card.querySelectorAll<HTMLDetailsElement>("details[data-camera-appearance]").forEach((settings) => {
        EchoShowEditor.openCameraSettings[settings.dataset.cameraAppearance || ""] = settings.open;
      });
    });
    const entities = editorEntities(this._hass, this.config);
    const { cameras, lights, temperatures, menuProfiles, isTemperatureSensor, staleCameraRefs } = entities;
    const choices = headerChoices(this.config, this._hass);
    const savedProfiles: EchoSavedDashboardProfile[] = Array.isArray(this.config.saved_profiles) ? this.config.saved_profiles : [];
    const fields = cameraFields(this.config, cameras, this._hass, this.entityAreas, EchoShowEditor.openCameraSettings);
    const { spans, cameraHeights, iconStateEntities, cameraOrder, actionLibrary } = fields;
    const deployment = deploymentReadiness(this.targets(), this._hass, this.config, this.selectedProfileId, menuProfiles);
    const {
      targets, selectedTarget, selectedProfileId, cardLibrary, savedCardLibrary,
      dependencyIssues, readinessItems, activeTarget, canApplyDash, selectedMode, selectedKioskMode,
    } = deployment;
    const builderPath = window.location.pathname.split("/").filter(Boolean)[0] || "";
    const wantedBuilderPath = "echo-show-dash-builder";
    const header = headerModel(choices, {
      config: this.config, hass: this._hass, menuProfiles, isTemperatureSensor, selectedTarget,
      activeTarget, managedDashboards: this.managedDashboards, selectedProfileId, savingDraft: this.savingDraft,
    });
    const {
      menuToggles, menuStatuses, appliedMenuBarDashboard, menuBarTroubleshooting,
    } = header;
    const detectionEditors = detectionMarkup(fields);
    const { markup: menuMarkup, orderedMenuCameras } = menuEditors({
      entities, fields, cardLibrary, config: this.config, areas: this.areas,
      entityAreas: this.entityAreas, menuAreaFilters: this.menuAreaFilters,
      areaRegistryLoading: this.areaRegistryLoading, areaRegistryError: this.areaRegistryError,
      dashboardDestinationsLoading: this.dashboardDestinationsLoading,
      dashboardDestinations: this.dashboardDestinations, dashboardDestinationsError: this.dashboardDestinationsError,
      openMenuCards: EchoShowEditor.openMenuCards, openMenuPickers: EchoShowEditor.openMenuPickers,
    });
    const managedDashboardList = managedListMarkup(this.managedDashboards, this.managedDashboardsError, targets);
    let rememberedMenuId = "";
    if (selectedProfileId) {
      try { rememberedMenuId = window.sessionStorage.getItem(this.menuSelectionKey(selectedProfileId)) || ""; } catch { /* Use the first menu. */ }
    }
    const selectedMenu = menuProfiles.find((menu) => menu.id === (this.selectedMenuId || rememberedMenuId)) || menuProfiles[0];
    if (selectedMenu) { this.selectedMenuId = selectedMenu.id; this.rememberSelectedMenu(); }
    const menuWorkspaceList = menuStructure(menuProfiles, this.selectedMenuId);
    const { requiredRowsForMenu, menuPreviewMarkup } = previewFrame({
      isSaving: () => this.savingDraft, getConfig: () => this.config, getHass: () => this._hass, getPreset: () => this.previewPreset,
      orderedMenuCameras, cameras, cardLibrary, menuProfiles, selectedProfileId, header,
    });
    const managedPreview = findManagedPreview(this.managedDashboards, selectedTarget);
    root.innerHTML = workspaceMarkup({
      builderPath, wantedBuilderPath, foundationCss, workspaceCss, precedenceCss,
      menuWorkspaceList, savedProfiles, selectedProfileId, activeTarget, readinessItems, dependencyIssues,
      sectionNavCollapsed: EchoShowEditor.sectionNavCollapsed,
      libraryMarkup, dialogMarkup, menuContentMarkup, menuProfiles, menuMarkup, setupMarkup, fields,
      savedCardLibrary, detectionEditors, headerMarkup, header, actionLibrary, deploymentMarkup,
      deployment, managedDashboardList, staleCameraRefs, hass: this._hass,
      deploymentError: this.deploymentError, standardDashboards: this.standardDashboards,
    });
    const headerControls = {
      getCurrentConfig: () => this.getCurrentConfig(),
      getHass: () => this._hass,
      emit: (patch: Record<string, unknown>, rerender: boolean) => this.emit(patch, rerender),
    };
    const loadIcons = () => loadMdiIconNames(this.iconCache);
    bindHeaderCanvas(root, header, menuProfiles, headerControls,
      iconStateEntities, () => this.shadowRoot, loadIcons, (options) => openBuilderDialog(options));
    insertAppHeader(root, { owner: this, savedProfiles, selectedProfileId });
    preparePreviewRows(root, menuProfiles, requiredRowsForMenu);
    const { menuSection, previewPanel } = arrangeMenuPanels(root, selectedMenu, cameras, this._hass, menuPreviewMarkup);
    // Reuse the registered runtime camera-wall element for the preview wall so
    // image containment, labels, detection presentation and native tile sizing
    // come from the same component used by the generated dashboard.
    appendPreviewSettingsStyle(root, previewPanel);
    const livePreview = createLivePreview({
      owner: this, root, menuSection, selectedMenu, cameras, menuProfiles, lights, temperatures,
      cardLibrary, headerControls, openBuilderDialog: (options) => openBuilderDialog(options), orderedMenuCameras, resolveLovelaceCards,
    });
    const { mountRuntimePreview, scalePreviewScreens, previewResizeObserver, runtimeContentPlaceholder } = livePreview;
    markSelectedMenu(menuSection, selectedMenu, this.selectedMenuId, menuProfiles);
    mountHeaderDefaults(root, this.config, headerControls);
    decorateDeployment(root, deployment, savedProfiles, menuProfiles, managedPreview);
    decorateOverview(root, {
      owner: this, savedProfiles, selectedProfileId, activeTarget, menuProfiles, menuToggles,
      menuStatuses, dependencyIssues, selectedTarget, selectedMode, selectedKioskMode, managedPreview,
      escapeHtml, tileCountLabel,
    });
    root.querySelectorAll<HTMLDetailsElement>("[data-menu-card]").forEach((card) => card.addEventListener("toggle", () => {
      const id = card.dataset.menuCard || "";
      if (card.open) {
        // Opening a menu editor is also a selection action. Keep the
        // persistent menu list in sync when the user opens a menu directly
        // rather than clicking its list row first.
        owner.selectedMenuId = id;
        owner.rememberSelectedMenu();
        root.querySelectorAll<HTMLButtonElement>("[data-menu-focus]").forEach((item) => {
          const selected = item.dataset.menuFocus === id;
          item.classList.toggle("selected", selected);
          if (selected) item.setAttribute("aria-current", "true");
          else item.removeAttribute("aria-current");
        });
        root.querySelectorAll<HTMLDetailsElement>("[data-menu-card]").forEach((other) => {
          if (other !== card && other.open) other.open = false;
          if (other !== card) EchoShowEditor.openMenuCards[other.dataset.menuCard || ""] = false;
        });
      }
      EchoShowEditor.openMenuCards[id] = card.open;
    }));
    root.querySelectorAll<HTMLSelectElement>("[data-menu-icon-placement], [data-toggle-icon-placement]").forEach((select) => {
      const label = select.closest("label");
      if (label?.firstChild?.nodeType === Node.TEXT_NODE) label.firstChild.textContent = "Content alignment ";
    });
    const selectPage = bindWorkspace(root, {
      owner: this, appliedMenuBarDashboard, selectedTarget, menuBarLayoutKey, menuBarTroubleshooting,
      setLastWorkspacePage: (page: string) => { EchoShowEditor.lastWorkspacePage = page; },
      getSectionNavCollapsed: () => EchoShowEditor.sectionNavCollapsed,
      setSectionNavCollapsed: (value: boolean) => { EchoShowEditor.sectionNavCollapsed = value; },
      menuProfiles, menuPreviewMarkup, extendPreviewColumnOptions, scalePreviewScreens,
      previewResizeObserver, mountRuntimePreview,
      callWS: (message: Record<string, unknown>) => this.callWS(message),
      render: () => this.render(), localDashboardPath,
    });
    selectPage(this.activeWorkspacePage);
    bindDashboardMaintenance(root, {
      callWS: (message) => this.callWS(message),
      location: window.location,
      builderPath,
      wantedBuilderPath,
      openBuilderDialog: (options) => openBuilderDialog(options),
      get managedDashboards() { return owner.managedDashboards; },
      set managedDashboards(items) { owner.managedDashboards = items; },
      get shadowRoot() { return owner.shadowRoot; },
      render: () => this.render(),
    });
    const readMenuProfiles = () => readMenuProfilesFromForm(root, this.shadowRoot, this.config, menuProfiles);
    const menuActions = {
      readMenuProfiles, emit: headerControls.emit,
      get selectedMenuId() { return owner.selectedMenuId; },
      set selectedMenuId(id: string) { owner.selectedMenuId = id; },
      get defaultMenuId() { return owner.config.default_menu_id; },
      get root() { return owner.shadowRoot; },
      rememberPickers: () => rememberOpenPickers(root, EchoShowEditor.openMenuPickers),
    };
    const openBuilderDialog = bindProfileActions(root, savedProfiles, selectedProfileId, {
      selectProfile: (id, resetMenu) => {
        this.selectedProfileId = id;
        if (resetMenu) this.selectedMenuId = "";
      },
      setLocalConfig: (patch) => {
        this.config = migrateMenuLayoutModes({ ...this.config, ...patch });
        this.hasUnsavedChanges = false;
        this.render();
      },
      emit: (patch, rerender) => this.emit(patch, rerender),
      getCurrentConfig: () => this.getCurrentConfig(),
      get savingDraft() { return owner.savingDraft; },
      beginSave: () => {
        this.preserveEditorOnNextConfig = true;
        this.savingDraft = true;
      },
      persistBuilderConfig: (config) => this.persistBuilderConfig(config),
      commitSave: (config, id) => {
        this.config = config;
        this.selectedProfileId = id;
        this.hasUnsavedChanges = false;
      },
      rejectSave: () => { this.preserveEditorOnNextConfig = false; },
      finishSave: () => { this.savingDraft = false; },
    });
    const cameraActions = {
      get config() { return owner.config; },
      getCurrentConfig: headerControls.getCurrentConfig,
      getHass: headerControls.getHass,
      emit: (patch: Record<string, unknown>, rerender = true) => this.emit(patch, rerender),
    };
    bindStaleCameras(root, cameraActions, staleCameraRefs, openBuilderDialog);
    // Text fields commit on change (blur/Enter), not every keystroke.  Emitting
    // config-changed while typing makes Home Assistant recreate this editor and
    // returns its scroll position to the top.
    // Camera label visibility is committed by the per-camera overlay handler
    // below. Do not also commit the whole form here: the duplicate listener
    // can race the per-camera update and restore another camera's checkbox.
    bindPreviewDevicePreset(root, {
      owner: this, getShadowRoot: () => this.shadowRoot, root, menuSection, menuPreviewMarkup, extendPreviewColumnOptions,
      mountRuntimePreview, scalePreviewScreens, requiredRowsForMenu,
    });
    bindMenuBasics(root, menuActions, () => this.emitCurrentConfig(), headerControls.getCurrentConfig, mountRuntimePreview);
    bindPreviewSizing(root, {
      owner: this, getShadowRoot: () => this.shadowRoot, root, menuSection, menuPreviewMarkup, extendPreviewColumnOptions,
      mountRuntimePreview, scalePreviewScreens, requiredRowsForMenu,
    });
    const updateMenus = bindMenuUpdates(root, menuActions);
    bindIconPickers(root, loadIcons, updateMenus,
      () => this.emit({ menu_toggles: readMenuToggles() }, false));
    bindInclusion(root, menuActions, (current) => {
      this.config = { ...this.config, menus: current };
      this.hasUnsavedChanges = true;
      this.render();
    });
    bindVisualCards(root, menuProfiles, readMenuProfiles, (current) => {
      this.config = { ...this.config, menus: current };
      this.hasUnsavedChanges = true;
      this.render();
    });
    bindMenuOrdering(root, menuActions, (menuId, value) => {
      this.menuAreaFilters[menuId] = value;
      this.render();
    });
    const editor = this;
    bindHolderActions(root, cardLibrary, menuProfiles, {
      get config() { return editor.config; },
      set config(value) { editor.config = value; },
      get shadowRoot() { return editor.shadowRoot; },
      callWS: (message) => this.callWS(message),
      getCurrentConfig: () => this.getCurrentConfig(),
      persistBuilderConfig: (config) => this.persistBuilderConfig(config),
      emit: (patch, rerender) => this.emit(patch, rerender),
      render: () => this.render(),
    });
    bindMenuList(root, menuActions, EchoShowEditor.openMenuCards);
    const readMenuToggles = bindStatusControls(root, headerControls);
    bindCameraActions(root, cameraActions);
    bindToggleControls(root, headerControls, readMenuToggles);
    bindOverlay(root, cameraActions, cameras);
    bindCameraLayout(root, cameraOrder, {
      get config() { return owner.config; },
      get selectedMenuId() { return owner.selectedMenuId; },
      getCurrentConfig: headerControls.getCurrentConfig, emit: headerControls.emit,
      menuPreviewMarkup, mountRuntimePreview,
    });
    bindDetectionChanges(root, cameraActions, cameraOrder);
    const presentation = {
      get hass() { return owner._hass; },
      get standardDashboards() { return owner.standardDashboards; },
      clearDeploymentError: () => { this.deploymentError = ""; },
      emit: (patch: Record<string, unknown>, rerender?: boolean) => this.emit(patch, rerender),
    };
    bindTargetAndStandard(root, targets, presentation);
    bindManagedApply(root, {
      canApplyDash, targets, selectedProfileId, savedProfiles, openBuilderDialog, cameras, lights, temperatures,
    }, {
      get hass() { return owner._hass; },
      get shadowRoot() { return owner.shadowRoot; },
      getCurrentConfig: () => this.getCurrentConfig(),
      callWS: (message) => this.callWS(message),
      persistBuilderConfig: (config) => this.persistBuilderConfig(config),
      set config(value: EchoDashboardConfig) { owner.config = value; },
      get managedDashboards() { return owner.managedDashboards; },
      set managedDashboards(items) { owner.managedDashboards = items; },
      set managedDashboardsLoaded(value: boolean) { owner.managedDashboardsLoaded = value; },
      get deploymentError() { return owner.deploymentError; },
      set deploymentError(value) { owner.deploymentError = value; },
      render: () => this.render(),
    });
    bindConnectionFields(root, presentation.emit);
  }
}

if (!customElements.get("echo-show-editor")) customElements.define("echo-show-editor", EchoShowEditor);













