import type { Hass } from "./ha";
import { setMenuVisibility } from "./menu-state";

export class EchoMenuMessage extends HTMLElement {
  private config: any = {};
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  connectedCallback() { this.render(); setMenuVisibility(this, this.config); }
  private render() { this.textContent = String(this.config.message || ""); }
}

/** Keeps the menu bar outside the responsive, optionally-scrollable content area. */
export class EchoMenuContent extends HTMLElement {
  private config: any = {}; private _hass?: Hass; private observer?: ResizeObserver; private contentObserver?: ResizeObserver; private layoutQueued = false;
  private onResize = () => this.queueLayout();
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  set hass(value: Hass) { this._hass = value; this.shadowRoot?.querySelectorAll<any>("[data-echo-content-card]").forEach((card) => { card.hass = value; }); }
  connectedCallback() { this.observer = new ResizeObserver(this.onResize); this.observer.observe(this); window.addEventListener("resize", this.onResize); }
  disconnectedCallback() { this.observer?.disconnect(); this.contentObserver?.disconnect(); window.removeEventListener("resize", this.onResize); }
  /**
   * Coalesce viewport and content size changes into one layout pass.
   */
  private queueLayout() {
    if (this.layoutQueued) return;
    this.layoutQueued = true;
    requestAnimationFrame(() => { this.layoutQueued = false; this.updateLayout(); });
  }
  private updateLayout() {
    const shell = this.shadowRoot?.querySelector<HTMLElement>(".shell");
    const content = this.shadowRoot?.querySelector<HTMLElement>(".content");
    if (!shell || !content || this.style.display === "none") return;
    const previewScale = Number(this.config.preview_width) > 0
      ? Math.min(1, (this.clientWidth || Number(this.config.preview_width)) / Number(this.config.preview_width))
      : 1;
    const available = Number(this.config.preview_height) > 0
      ? Number(this.config.preview_height) * previewScale
      : Math.max(80, Math.floor(window.innerHeight - this.getBoundingClientRect().top - 6));
    shell.style.height = `${available}px`;
    if (this.config.content_overflow === "scroll") return;

    // The shared canvas fits by sizing its rows inside the available height.
    // Keep the content and its columns at their native width.
    const children = Array.from(content.children);
    const canvas = children.find((child) => child.localName === "echo-menu-canvas");
    if (canvas) {
      content.style.height = "100%";
      content.style.gridTemplateRows = children.map((child) => child === canvas ? "minmax(0,1fr)" : "auto").join(" ");
      canvas.setAttribute("data-fit-preview", "");
    }
  }
  private async render() {
    const root = this.shadowRoot ?? this.attachShadow({mode:"open"});
    const scrolling = this.config.content_overflow === "scroll";
    root.innerHTML = `<style>:host{display:block;justify-self:stretch;align-self:stretch;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "visible" : "hidden"}}.shell{position:relative;width:100%;max-width:100%;min-width:0;box-sizing:border-box;min-height:80px;overflow:${scrolling ? "auto" : "hidden"};overscroll-behavior:contain;scrollbar-width:${scrolling ? "thin" : "none"}}.shell::-webkit-scrollbar{display:${scrolling ? "block" : "none"};width:${scrolling ? "7px" : "0"};height:${scrolling ? "7px" : "0"}}.content{display:grid;grid-template-columns:minmax(0,1fr);width:100%;max-width:100%;min-width:0;box-sizing:border-box;gap:6px;padding:0 4px 4px;overflow:${scrolling ? "visible" : "hidden"}}.content>*{min-width:0;max-width:100%;width:100%;box-sizing:border-box}</style><section class="shell" aria-label="Menu content"><div class="content"></div></section>`;
    const content = root.querySelector<HTMLElement>(".content")!;
    this.contentObserver?.disconnect();
    this.contentObserver = new ResizeObserver(() => this.queueLayout());
    this.contentObserver.observe(content);
    const cards = Array.isArray(this.config.cards) ? this.config.cards : [];
    try {
      const helpers = await (window as any).loadCardHelpers?.();
      if (!helpers?.createCardElement) throw new Error("Card helpers unavailable");
      for (const config of cards) {
        if (!config || typeof config !== "object") continue;
        const card = helpers.createCardElement(config) as any;
        card.dataset.echoContentCard = "";
        if (this._hass) card.hass = this._hass;
        content.appendChild(card);
      }
    } catch {
      content.innerHTML = '<div class="empty">Menu content could not be loaded.</div>';
    }
    // The first pass establishes the menu height; the second catches cards
    // (notably camera walls) that derive their own grid after insertion.
    requestAnimationFrame(() => { this.updateLayout(); requestAnimationFrame(() => this.updateLayout()); });
  }
}
