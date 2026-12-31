import { cameraAppearance, cameraFields } from "./camera-fields";
import { bindCameraActions, bindDetectionChanges, bindOverlay } from "./camera-actions";
import type { Hass } from "./contracts";
import { tileRowSpan } from "../grid-size";
import type { EchoMenuConfig } from "../model/dashboard";
import { escapeHtml } from "./fields";
import { tileHeightOptions } from "./menu-model";
import type { bindProfileActions } from "./profiles";

interface PreviewDialogContext {
  readonly config: any;
  getHass: () => Hass | undefined;
  entityAreas: Record<string, string>;
  readonly selectedMenuId: string;
  getCurrentConfig: () => any;
  emit: (patch: Record<string, unknown>, rerender: boolean) => void;
  cameras: readonly { entityId: string; label: string }[];
  runtimeCameras: readonly unknown[];
  mountRuntimePreview: (menu: EchoMenuConfig) => Promise<void>;
  openBuilderDialog: ReturnType<typeof bindProfileActions>;
}

export function bindPreviewDialogs(root: ShadowRoot, runtimeHost: HTMLElement, state: PreviewDialogContext) {
  const { cameras, runtimeCameras, mountRuntimePreview, openBuilderDialog } = state;
  if (!runtimeHost.dataset.builderCanvasSettings) {
    runtimeHost.dataset.builderCanvasSettings = '1';
    runtimeHost.addEventListener('echo-builder-canvas-settings', (event) => {
      const { id = '', kind = '' } = (event as CustomEvent).detail || {};
      if (!id) return;
      if (kind === 'camera') {
        runtimeHost.dispatchEvent(new CustomEvent('echo-builder-camera-action', { detail: { action: 'settings', entity: String(id).slice(7) } }));
        return;
      }
      const currentMenu = state.getCurrentConfig().menus.find((entry: any) => entry.id === state.selectedMenuId);
      if (!currentMenu) return;
      root.querySelector('.canvas-tile-settings-modal')?.remove();
      const entity = String(id).replace(/^[^:]+:/, '');
      const initial = currentMenu.canvas_layouts?.[id] || currentMenu.item_layouts?.[entity] || currentMenu.lovelace_card_layouts?.[entity] || {};
      const modal = document.createElement('div');
      modal.className = 'camera-settings-modal canvas-tile-settings-modal';
      modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
      modal.innerHTML = `<section class="camera-settings-dialog"><header><h3>${escapeHtml(entity)} tile settings</h3><button type="button" class="camera-settings-close" aria-label="Close tile settings">×</button></header><div class="row"><label>Tile width <select data-canvas-width>${[1,2,3,4,5,6].map((n) => `<option value="${n}" ${n === (Number(initial.width) || 1) ? 'selected' : ''}>${n} wide</option>`).join('')}</select></label><label>Tile height <select data-canvas-height>${tileHeightOptions(initial.height)}</select></label></div><button type="button" class="danger-action" data-canvas-remove>Remove from this menu</button></section>`;
      root.append(modal);
      const close = () => modal.remove();
      modal.querySelector('.camera-settings-close')?.addEventListener('click', close);
      modal.addEventListener('click', (click) => { if (click.target === modal) close(); });
      const save = () => {
        const width = Number(modal.querySelector<HTMLSelectElement>('[data-canvas-width]')?.value) || 1;
        const height = Number(modal.querySelector<HTMLSelectElement>('[data-canvas-height]')?.value) || 1;
        const layouts = { ...(currentMenu.canvas_layouts || {}), [id]: { ...(currentMenu.canvas_layouts?.[id] || {}), width, height } };
        state.emit({ menus: state.getCurrentConfig().menus.map((entry: any) => entry.id === currentMenu.id ? { ...entry, canvas_layouts: layouts } : entry) }, true);
      };
      modal.querySelectorAll('select').forEach((select) => select.addEventListener('change', () => { save(); close(); }));
      modal.querySelector<HTMLButtonElement>('[data-canvas-remove]')?.addEventListener('click', async () => {
        if (await openBuilderDialog({ title: `Remove “${entity}” from this menu?`, message: 'This removes the selected tile from this Dash menu. It does not delete the Home Assistant entity or saved card.', kind: 'confirm', confirmLabel: 'Remove tile' }) !== true) return;
        const cleanId = String(id);
        const entityId = cleanId.replace(/^[^:]+:/, '');
        const menus = state.getCurrentConfig().menus.map((entry: any) => {
          if (entry.id !== currentMenu.id) return entry;
          const next = { ...entry, cameras: (entry.cameras || []).filter((value: string) => value !== entityId), lights: (entry.lights || []).filter((value: string) => value !== entityId), temperatures: (entry.temperatures || []).filter((value: string) => value !== entityId), lovelace_card_ids: (entry.lovelace_card_ids || []).filter((value: string) => value !== entityId), canvas_order: (entry.canvas_order || []).filter((value: string) => value !== cleanId) };
          const layouts = { ...(next.canvas_layouts || {}) }; delete layouts[cleanId]; next.canvas_layouts = layouts;
          return next;
        });
        close(); state.emit({ menus }, true);
      });
    });
  }
  runtimeHost.querySelector('.preview-camera-overlay')?.remove();
  if (runtimeCameras.length && !runtimeHost.dataset.builderCameraActions) {
    runtimeHost.dataset.builderCameraActions = '1';
    runtimeHost.addEventListener('echo-builder-camera-action', (event) => {
      const detail = (event as CustomEvent).detail || {};
      const entity = String(detail.entity || ''); const action = String(detail.action || '');
      if (!entity) return;
      if (action === 'settings') {
        const camera = cameras.find(item => item.entityId === entity);
        if (camera) {
          const fields = cameraFields(state.config, [...cameras], state.getHass(), state.entityAreas);
          const details = document.createElement("div");
          details.innerHTML = cameraAppearance(fields, camera);
          const settingsRow = details.querySelector<HTMLElement>('.camera-settings-row');
          if (settingsRow && !settingsRow.querySelector('[data-camera-tile-width]')) {
            const widthLabel = document.createElement('label'); widthLabel.textContent = 'Tile width';
            const width = document.createElement('select'); width.dataset.cameraTileWidth = entity;
            [1, 2, 3].forEach((value) => { const option = document.createElement('option'); option.value = String(value); option.textContent = `${value} ${value === 1 ? 'box' : 'boxes'}`; option.selected = Math.max(1, Math.min(3, Number(state.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === state.selectedMenuId)?.canvas_layouts?.[`camera:${entity}`]?.width) || Number(state.config.camera_spans?.[entity]) || 1)) === value; width.append(option); });
            width.addEventListener('change', () => { const spans = { ...(state.config.camera_spans || {}) }; spans[entity] = Math.max(1, Math.min(3, Number(width.value) || 1)); const menus = state.getCurrentConfig().menus.map((menu: EchoMenuConfig) => menu.id === state.selectedMenuId ? { ...menu, canvas_layouts: { ...(menu.canvas_layouts || {}), [`camera:${entity}`]: { ...(menu.canvas_layouts?.[`camera:${entity}`] || {}), width: spans[entity], height: Number(menu.canvas_layouts?.[`camera:${entity}`]?.height) || Number(state.config.camera_heights?.[entity]) || 1 } } } : menu); state.emit({ camera_spans: spans, menus }, false); refreshPreview(); });
            settingsRow.append(widthLabel); widthLabel.append(width);
            const heightLabel = document.createElement('label'); heightLabel.textContent = 'Tile height';
            const height = document.createElement('select'); height.dataset.cameraTileHeight = entity;
            height.addEventListener('change', () => {
              const id = `camera:${entity}`;
              const tile = runtimeHost.querySelector('echo-menu-canvas')?.shadowRoot?.querySelector<HTMLElement>(`[data-canvas-item="${CSS.escape(id)}"]`);
              runtimeHost.dispatchEvent(new CustomEvent('echo-builder-canvas-resize', {
                detail: { id, width: Number(tile?.dataset.canvasWidth) || Number(width.value) || 1, height: tileRowSpan(height.value) },
              }));
            });
            settingsRow.append(heightLabel); heightLabel.append(height);
          }
          const refreshPreview = () => {
            const current = state.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === state.selectedMenuId);
            if (current) void mountRuntimePreview(current);
          };
          const height = details.querySelector<HTMLSelectElement>('[data-camera-tile-height]');
          const currentMenu = state.getCurrentConfig().menus.find((menu: EchoMenuConfig) => menu.id === state.selectedMenuId);
          if (height) height.innerHTML = tileHeightOptions(currentMenu?.canvas_layouts?.[`camera:${entity}`]?.height ?? state.config.camera_heights?.[entity]);
          if (!details.querySelector('[data-camera-zoom]')) {
            const zoomLabel = document.createElement('label'); zoomLabel.textContent = 'Image zoom (%)';
            const zoom = document.createElement('input'); zoom.type = 'number'; zoom.inputMode = 'numeric'; zoom.min = '100'; zoom.max = '300'; zoom.step = '1'; zoom.value = String(Math.max(100, Math.min(300, Number(state.config.camera_overlays?.[entity]?.zoom || 100)))); zoom.dataset.cameraZoom = entity;
            const applyZoom = () => { const next = { ...(state.config.camera_overlays || {}) }; const value = Math.max(100, Math.min(300, Number(zoom.value) || 100)); zoom.value = String(value); next[entity] = { ...(next[entity] || {}), zoom: value }; state.emit({ camera_overlays: next }, false); void refreshPreview(); };
            zoom.addEventListener('input', applyZoom); zoom.addEventListener('change', applyZoom);
            details.querySelector('.camera-settings-row')?.append(zoomLabel); zoomLabel.append(zoom);
          }
          if (!details.querySelector('[data-camera-offset-x]')) {
            const makeOffset = (axis: 'x' | 'y') => {
              const label = document.createElement('label'); label.className = 'camera-offset-field';
              const heading = document.createElement('span'); heading.textContent = `Offset ${axis.toUpperCase()}`;
              const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'camera-offset-reset'; reset.textContent = 'Reset'; reset.setAttribute('aria-label', `Reset offset ${axis.toUpperCase()}`);
              label.append(heading, reset);
              const input = document.createElement('input'); input.type = 'number'; input.inputMode = 'numeric'; input.min = '-100'; input.max = '100'; input.step = '1';
              input.dataset[axis === 'x' ? 'cameraOffsetX' : 'cameraOffsetY'] = entity;
              input.setAttribute('aria-label', `Move frame ${axis === 'x' ? 'horizontally' : 'vertically'}`);
              input.value = String(Math.max(-100, Math.min(100, Number(state.config.camera_overlays?.[entity]?.[`offset_${axis}`] || 0))));
              const applyOffset = () => { const next = { ...(state.config.camera_overlays || {}) }; const offset = Math.max(-100, Math.min(100, Number(input.value) || 0)); input.value = String(offset); next[entity] = { ...(next[entity] || {}), [`offset_${axis}`]: offset }; state.emit({ camera_overlays: next }, false); void refreshPreview(); };
              input.addEventListener('input', applyOffset); input.addEventListener('change', applyOffset);
              reset.addEventListener('click', () => { input.value = '0'; input.dispatchEvent(new Event('change', { bubbles: true })); });
              settingsRow?.append(label); label.append(input);
            };
            makeOffset('x'); makeOffset('y');
          }
          root.querySelector<HTMLElement>('.camera-settings-modal')?.remove();
          const modal = document.createElement('div');
          modal.className = 'camera-settings-modal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
          const dialog = document.createElement('section'); dialog.className = 'camera-settings-dialog';
          const heading = document.createElement('header');
          heading.innerHTML = `<h3>${escapeHtml((cameras.find((camera) => camera.entityId === entity)?.label || entity))} settings</h3><div class="camera-settings-heading-actions"><button type="button" class="primary-action" data-camera-settings-save>Save settings</button><button type="button" class="danger-action" data-remove-camera-from-menu>Remove from this menu</button><button type="button" class="camera-settings-close" aria-label="Close camera settings">×</button></div>`;
          dialog.append(heading, details); modal.append(dialog); root.append(modal);
          const actions = {
            get config() { return state.config; },
            getCurrentConfig: state.getCurrentConfig,
            getHass: state.getHass,
            emit: (patch: Record<string, unknown>, render = true) => state.emit(patch, render),
          };
          bindCameraActions(details, actions);
          bindDetectionChanges(details, actions, fields.cameraOrder);
          bindOverlay(root, actions, cameras);
          const close = () => modal.remove();
          heading.querySelector('.camera-settings-close')?.addEventListener('click', close);
          heading.querySelector<HTMLButtonElement>('[data-camera-settings-save]')?.addEventListener('click', () => {
            close();
            root.querySelector<HTMLButtonElement>('#save-profile')?.click();
          });
          // Keep the modal open while changing Show name so the user can
          // verify the camera-specific state before moving to another tile.
          heading.querySelector<HTMLButtonElement>('[data-remove-camera-from-menu]')?.addEventListener('click', async () => {
            if (await openBuilderDialog({ title: `Remove “${entity}” from this menu?`, message: 'This removes the camera tile from the selected menu. It does not delete the Home Assistant camera.', kind: 'confirm', confirmLabel: 'Remove camera' }) !== true) return;
            const menus = state.getCurrentConfig().menus.map((menu: any) => menu.id === state.selectedMenuId ? { ...menu, cameras: (menu.cameras || []).filter((value: string) => value !== entity), canvas_order: (menu.canvas_order || []).filter((value: string) => value !== `camera:${entity}`), canvas_layouts: Object.fromEntries(Object.entries(menu.canvas_layouts || {}).filter(([key]) => key !== `camera:${entity}`)) } : menu);
            close(); state.emit({ menus }, true);
          });
          modal.addEventListener('click', (click) => { if (click.target === modal) close(); });
        }
        return;
      }
    });
  }
}
