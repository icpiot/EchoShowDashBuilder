import type { EchoMenuConfig } from "../model/dashboard";
import type { PreviewPreset } from "./preview-frame";

export interface PreviewControlsContext {
  owner: any;
  getShadowRoot: () => ShadowRoot | null;
  root: ShadowRoot;
  menuSection: HTMLElement | null;
  menuPreviewMarkup: (menu: EchoMenuConfig | undefined) => string;
  extendPreviewColumnOptions: (scope: ParentNode) => void;
  mountRuntimePreview: (menu: EchoMenuConfig | undefined) => Promise<unknown>;
  scalePreviewScreens: (scope?: ParentNode) => void;
  requiredRowsForMenu: (menu: EchoMenuConfig | undefined) => number;
}
export function bindPreviewDevicePreset(root: ShadowRoot, context: PreviewControlsContext) {
  const { owner, getShadowRoot, menuSection, menuPreviewMarkup, extendPreviewColumnOptions, mountRuntimePreview, scalePreviewScreens } = context;
    const refreshPreviewDevicePreset = (input: HTMLSelectElement) => {
      const next = input.value as PreviewPreset;
      if (next !== "all" && next !== "show8" && next !== "show5") return;
      owner.previewPreset = next;
      // This is a transient reference-device choice; do not emit or persist it.
      // Replace only the preview markup so each successive selection updates
      // the same workspace instead of relying on a full editor redraw.
      const preview = menuSection?.querySelector<HTMLElement>("[data-menu-preview]");
      const current = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
      if (preview) {
        preview.innerHTML = menuPreviewMarkup(current);
        extendPreviewColumnOptions(preview);
        // Rebind the newly-rendered selector. Replacing the preview markup
        // also replaces the select element, so a one-time listener would make
        // only the first preset change work.
        bindPreviewDevicePreset(preview);
        void mountRuntimePreview(current);
        scalePreviewScreens(preview);
      }
    };
    const bindPreviewDevicePreset = (scope: ParentNode) => scope.querySelectorAll<HTMLSelectElement>("[data-preview-device-preset]").forEach((input) => input.addEventListener("change", () => refreshPreviewDevicePreset(input)));
    bindPreviewDevicePreset(root);

}

export function bindPreviewSizing(root: ShadowRoot, context: PreviewControlsContext) {
  const { owner, getShadowRoot, mountRuntimePreview, requiredRowsForMenu } = context;
    root.querySelectorAll<HTMLSelectElement>("[data-preview-content-overflow]").forEach((input) => input.addEventListener("change", () => {
      const rows = input.closest<HTMLElement>("[data-preview-settings]")?.querySelector<HTMLSelectElement>("[data-preview-rows]");
      const warning = input.closest<HTMLElement>("[data-preview-settings]")?.querySelector<HTMLElement>(".preview-row-warning");
      if (rows) { rows.disabled = false; }
      if (warning) warning.hidden = input.value === "scroll";
      const current = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
      if (current) { void mountRuntimePreview(current); }
      // The broad select-change listener above may synchronously rerender the
      // settings card before this focused handler runs.  Re-hide any warning
      // that was recreated from that intermediate Fit snapshot; Scrollable
      // mode has no row limit and must never display a stale compression alert.
      if (input.value === "scroll") {
        setTimeout(() => {
          const settings = getShadowRoot()?.querySelector<HTMLElement>(`[data-preview-settings="${CSS.escape(owner.selectedMenuId || "")}"]`);
          settings?.querySelector<HTMLElement>(".preview-row-warning")?.setAttribute("hidden", "");
          settings?.querySelector<HTMLElement>("[data-row-confirm]")?.remove();
        }, 0);
      }
    }));
    root.querySelectorAll<HTMLSelectElement>("[data-preview-rows]").forEach((input) => {
      input.dataset.lastRowValue = input.value;
      input.addEventListener("change", (event) => {
        const selectedRows = Number(input.value) || 0;
        const current = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
        const requiredRows = requiredRowsForMenu(current);
        if (selectedRows > 0 && requiredRows > selectedRows) {
          event.preventDefault();
          event.stopImmediatePropagation();
          // Keep the user's requested value visible while confirmation is
          // pending. Reverting the select to the previous value made a
          // legitimate change (for example 6 -> 5) look ignored and left the
          // warning text describing the wrong target.
          input.value = String(selectedRows);
          const rowWarning = input.closest<HTMLElement>("[data-preview-settings]")?.querySelector<HTMLElement>(".preview-row-warning");
          if (rowWarning) rowWarning.textContent = `⚠ Current tile arrangement needs ${requiredRows} rows. Setting ${selectedRows} rows will compress/reflow the tiles to fit the menu height.`;
          const settings = input.closest<HTMLElement>("[data-preview-settings]");
          settings?.querySelector("[data-row-confirm]")?.remove();
          if (settings) {
            const prompt = document.createElement("div");
            prompt.dataset.rowConfirm = "true";
            prompt.setAttribute("role", "alertdialog");
            prompt.style.cssText = "grid-column:1/-1;padding:10px 11px;border:1px solid #e7b55a;border-radius:8px;background:#fff7df;color:#6e4b00;font-size:.78rem;line-height:1.35;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap";
            const message = document.createElement("span");
            message.textContent = `This arrangement needs ${requiredRows} rows. Reduce it to ${selectedRows} rows and compress/reflow the tiles?`;
            const actions = document.createElement("span");
            actions.style.cssText = "display:flex;gap:6px";
            const accept = document.createElement("button");
            accept.type = "button";
            accept.textContent = "Reduce rows";
            const keep = document.createElement("button");
            keep.type = "button";
            keep.textContent = `Keep ${requiredRows} rows`;
            actions.append(accept, keep);
            prompt.append(message, actions);
            settings.append(prompt);
            accept.addEventListener("click", () => {
              input.value = String(selectedRows);
              input.dataset.lastRowValue = input.value;
              prompt.remove();
              settings?.querySelector(".preview-row-warning")?.remove();
              owner.emitCurrentConfig();
              const next = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
              if (next) {
                next.rows = selectedRows;
                const savedMenu = (owner.config.menus || []).find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
                if (savedMenu) savedMenu.rows = selectedRows;
                owner.config.row_fit_overrides = { ...(owner.config.row_fit_overrides || {}), [owner.selectedMenuId]: selectedRows };
                void mountRuntimePreview(next);
              }
            });
            keep.addEventListener("click", () => {
              if (!input.querySelector(`option[value="${requiredRows}"]`)) input.append(new Option(`${requiredRows} rows`, String(requiredRows)));
              input.value = String(requiredRows);
              input.dataset.lastRowValue = input.value;
              prompt.remove();
              owner.emitCurrentConfig();
              const next = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
              delete (owner.config.row_fit_overrides || {})[owner.selectedMenuId];
              if (next) void mountRuntimePreview(next);
            });
          }
          return;
        }
        input.dataset.lastRowValue = input.value;
      }, true);
    });
    root.querySelector<HTMLButtonElement>("[data-preview-reset-layout]")?.addEventListener("click", () => {
      const menus = owner.getCurrentConfig().menus.map((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId
        ? { ...menu, layout_mode: "auto" as const, canvas_order: [], canvas_layouts: {} }
        : menu);
      owner.emit({ menus }, true);
    });
    root.querySelectorAll<HTMLSelectElement>("[data-preview-columns]").forEach((input) => input.addEventListener("change", () => {
      const current = owner.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === owner.selectedMenuId);
      if (current) current.columns = Math.max(0, Math.min(10, Number(input.value) || 0)) || undefined;
    }, true));

}

