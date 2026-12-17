import type { Hass } from "./ha";
import { setMenuVisibility } from "./menu-state";
import { styles, escapeAttribute } from "./tile-markup";

export class EchoLightControls extends HTMLElement {
  private config: any = {}; private _hass?: Hass;
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  set hass(value: Hass) { this._hass = value; this.render(); }
  connectedCallback() { this.render(); }
  private render() {
    const root = this.shadowRoot ?? this.attachShadow({mode:'open'});
    const lights = Array.isArray(this.config.lights) ? this.config.lights : [];
    const requestedColumns = Number(this.config.columns);
    const columns = Number.isFinite(requestedColumns) && requestedColumns >= 1
      ? Math.min(10, Math.floor(requestedColumns))
      : 0;
    root.innerHTML = `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden}${styles}.light-list{display:grid;width:100%;max-width:100%;min-width:0;grid-template-columns:${columns ? `repeat(${columns},minmax(0,1fr))` : 'repeat(auto-fit,minmax(min(100%,260px),1fr))'};gap:8px;overflow:hidden}.light{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;min-width:0;padding:12px;border-radius:10px;background:var(--ha-card-background,#20252b);color:#f5f7fa}:host([data-canvas-child]) .light-list,:host([data-canvas-child]) .light{height:100%;min-height:0}:host([data-canvas-child]) .light{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:minmax(0,1fr) auto;gap:clamp(2px,1cqi,5px);padding:clamp(4px,4cqi,7px);border-radius:7px}:host([data-canvas-child]) .light-name{font-size:clamp(11px,8cqi,14px)}:host([data-canvas-child]) .light-state{font-size:clamp(9px,7cqi,11px)}:host([data-canvas-child]) .light button{align-self:center;max-width:100%;padding:clamp(3px,3cqi,6px) clamp(4px,3cqi,8px);font-size:clamp(9px,7cqi,11px);border-radius:5px}:host([data-canvas-child]) .brightness{grid-row:2;gap:clamp(2px,1cqi,5px);font-size:clamp(8px,2.2cqi,10px);white-space:nowrap}:host([data-canvas-child]) .brightness input{min-width:0;height:12px}.light-name{font-size:clamp(14px,2vw,20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.light-state{opacity:.82;font-size:.85em}.light button{border:0;border-radius:8px;padding:10px 16px;background:var(--primary-color,#03a9f4);color:#fff;font:inherit;cursor:pointer;white-space:nowrap}.light button[aria-pressed=true]{background:var(--success-color,#4caf50)}.brightness{grid-column:1/-1;display:flex;gap:10px;align-items:center;min-width:0}.brightness input{flex:1;min-width:80px}</style><section class="light-list" aria-label="Light controls"></section>`;
    const list = root.querySelector('.light-list')!;
    if (!lights.length) { list.innerHTML = '<div class="empty">No lights are configured.</div>'; return; }
    for (const light of lights) {
      const state = this._hass?.states[light.entity];
      const on = state?.state === 'on';
      const brightness = Number(state?.attributes?.brightness);
      const supportsBrightness = Number.isFinite(brightness) && brightness >= 0;
      const tile = document.createElement('article'); tile.className = 'light';
      const layout = this.config.layouts?.[light.entity] || {};
      tile.style.order = String(Math.max(0, Number(layout.order || 0)));
      tile.style.gridColumn = `span ${Math.max(1, Math.min(columns || 6, Number(layout.width) || 1))}`;
      tile.style.gridRow = `span ${Math.max(1, Math.min(3, Number(layout.height) || 1))}`;
        const safeLabel = escapeAttribute(light.label || light.entity);
        tile.innerHTML = `<div><div class="light-name">${safeLabel}</div><div class="light-state">${on ? 'On' : 'Off'}</div></div><button type="button" aria-pressed="${on}">${on ? 'Turn off' : 'Turn on'}</button>${supportsBrightness ? `<label class="brightness">Brightness <input type="range" min="1" max="100" value="${Math.max(1, Math.round(brightness / 255 * 100))}" aria-label="${safeLabel} brightness"><span>${Math.round(brightness / 255 * 100)}%</span></label>` : ''}`;
      tile.querySelector('button')?.addEventListener('click', async () => {
        await this._hass?.callService?.('light', on ? 'turn_off' : 'turn_on', { entity_id: light.entity });
      });
      tile.querySelector<HTMLInputElement>('input[type=range]')?.addEventListener('change', async (event) => {
        const value = Number((event.currentTarget as HTMLInputElement).value);
        await this._hass?.callService?.('light', 'turn_on', { entity_id: light.entity, brightness_pct: value });
      });
      list.appendChild(tile);
    }
  }
}

export class EchoTemperatureReadings extends HTMLElement {
  private config: any = {}; private _hass?: Hass;
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  set hass(value: Hass) { this._hass = value; this.render(); }
  connectedCallback() { this.render(); }
  private render() {
    const root = this.shadowRoot ?? this.attachShadow({mode:'open'});
    const sensors = Array.isArray(this.config.sensors) ? this.config.sensors : [];
    const requestedColumns = Number(this.config.columns);
    const columns = Number.isFinite(requestedColumns) && requestedColumns >= 1
      ? Math.min(10, Math.floor(requestedColumns))
      : 0;
    root.innerHTML = `<style>${styles}.temperature-list{display:grid;grid-template-columns:${columns ? `repeat(${columns},minmax(0,1fr))` : 'repeat(auto-fit,minmax(min(100%,220px),1fr))'};gap:8px}.temperature{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-radius:10px;background:var(--ha-card-background,#20252b);color:#f5f7fa}.temperature-name{font-size:clamp(14px,2vw,19px)}.temperature-value{font-size:clamp(22px,3.4vw,34px);font-weight:600;white-space:nowrap}</style><section class="temperature-list" aria-label="Temperature readings"></section>`;
    const list = root.querySelector('.temperature-list')!;
    if (!sensors.length) { list.innerHTML = '<div class="empty">No temperature sensors are configured.</div>'; return; }
    for (const sensor of sensors) {
      const state = this._hass?.states[sensor.entity];
      const tile = document.createElement('article'); tile.className = 'temperature';
      const layout = this.config.layouts?.[sensor.entity] || {};
      tile.style.order = String(Math.max(0, Number(layout.order || 0)));
      tile.style.gridColumn = `span ${Math.max(1, Math.min(columns || 6, Number(layout.width) || 1))}`;
      tile.style.gridRow = `span ${Math.max(1, Math.min(3, Number(layout.height) || 1))}`;
      const name = document.createElement('span'); name.className = 'temperature-name'; name.textContent = sensor.label || sensor.entity;
      const value = document.createElement('strong'); value.className = 'temperature-value';
      const current = state?.state;
      value.textContent = current === undefined || current === 'unavailable' || current === 'unknown'
        ? '—'
        : `${current}${state?.attributes?.unit_of_measurement ? ` ${state.attributes.unit_of_measurement}` : ''}`;
      tile.append(name, value);
      tile.addEventListener('click', () => this.dispatchEvent(new CustomEvent('hass-more-info',{bubbles:true,composed:true,detail:{entityId:sensor.entity}})));
      list.appendChild(tile);
    }
  }
}
