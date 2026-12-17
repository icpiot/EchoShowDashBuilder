import type { Hass } from "./ha";
import { setMenuVisibility } from "./menu-state";

/** Renders saved Lovelace cards in an adaptive Echo-sized grid without changing their configurations. */
export class EchoCardLayout extends HTMLElement {
  private config: any = {}; private _hass?: Hass;
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  set hass(value: Hass) { this._hass = value; this.shadowRoot?.querySelectorAll<any>('[data-echo-card]').forEach((card) => { card.hass = value; }); }
  connectedCallback() { this.render(); }
  private async render() {
    const root = this.shadowRoot ?? this.attachShadow({mode:'open'});
    const cards = Array.isArray(this.config.cards) ? this.config.cards : [];
    const columns = Math.max(1, Math.min(10, Number(this.config.columns) || 3));
    const naturalSize = this.config.natural_size === true;
    root.innerHTML = `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:hidden}.grid{display:grid;width:100%;max-width:100%;min-width:0;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-auto-rows:minmax(104px,auto);gap:8px;overflow:hidden}.item{width:100%;min-width:0;min-height:0;overflow:hidden}.item>*{display:block;width:100%;max-width:100%;height:100%;min-height:100%;overflow:hidden}</style><section class="grid" aria-label="Custom cards"></section>`;
    if (this.config.fit_size) {
      const sizing = document.createElement('style');
      sizing.textContent = ':host,.grid{height:100%;min-height:0}.grid{grid-auto-rows:minmax(0,1fr)}.item{overflow:auto;scrollbar-width:thin}.item>*{height:auto}';
      root.append(sizing);
    } else if (naturalSize) {
      const sizing = document.createElement('style');
      sizing.textContent = ':host{overflow:visible}.grid{align-items:start;overflow:visible}.item{height:auto;align-self:start;overflow:visible}.item>*{height:auto;min-height:auto;overflow:visible}';
      root.append(sizing);
    }
    const grid = root.querySelector('.grid')!;
    if (!cards.length) return;
    try {
      const helpers = await (window as any).loadCardHelpers?.();
      if (!helpers?.createCardElement) throw new Error('Card helpers unavailable');
      for (const item of cards) {
        if (!item?.config) continue;
        const wrapper = document.createElement('div');
        wrapper.className = 'item';
        wrapper.style.width = '100%';
        wrapper.style.gridColumn = `span ${Math.max(1, Math.min(columns, Number(item.width) || 1))}`;
        wrapper.style.gridRow = `span ${Math.max(1, Math.min(3, Number(item.height) || 1))}`;
        // Button Card needs its card surface explicitly stretched; otherwise a
        // multi-row grid item grows while the card remains one row high.  Give
        // copied cards a predictable icon size too: source dashboard cards can
        // contain percentage-based icon styling which becomes a tiny dot after
        // being placed in an Echo grid cell.
        // Echo screens are viewed from further away than the desktop preview.
        // Use a deliberately larger, touch-screen-readable icon scale.
        const iconSize = Number(item.width) >= 2 || Number(item.height) >= 2 ? '80px' : '64px';
        const config = item.config?.type === 'custom:button-card'
          ? {
              ...item.config,
              styles: {
                ...(item.config.styles || {}),
                card: [...(Array.isArray(item.config.styles?.card) ? item.config.styles.card : []), { height: naturalSize ? 'auto' : '100%' }],
                icon: [...(Array.isArray(item.config.styles?.icon) ? item.config.styles.icon : []), { width: `${iconSize} !important`, height: `${iconSize} !important`, 'min-width': `${iconSize} !important`, 'min-height': `${iconSize} !important` }],
                // Some source cards also constrain the icon container itself.
                // Stretch it with the icon so the graphic cannot be cropped to
                // a thin strip in the Echo grid.
                img_cell: [...(Array.isArray(item.config.styles?.img_cell) ? item.config.styles.img_cell : []), { width: `${iconSize} !important`, height: `${iconSize} !important`, 'min-width': `${iconSize} !important`, 'min-height': `${iconSize} !important`, overflow: 'visible !important' }],
              },
            }
          : item.config;
        const card = helpers.createCardElement(config) as any;
        card.dataset.echoCard = String(item.id || '');
        card.style.height = naturalSize ? 'auto' : '100%';
        card.style.minHeight = naturalSize ? 'auto' : '100%';
        if (this._hass) card.hass = this._hass;
        wrapper.appendChild(card); grid.appendChild(wrapper);
      }
    } catch {
      grid.innerHTML = '<div class="empty">Custom cards could not be loaded.</div>';
    }
  }
}
