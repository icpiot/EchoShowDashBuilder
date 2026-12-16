import { MAX_CONTENT_GRID_ROWS, tileRowSpan } from "./grid-size";
import { MENU_BAR_MAX_COLUMNS, menuBarGrid } from "./menu-bar-grid";

import { echoCallAvailability, echoCallDevices, matchesEchoCallNode } from "./echo-call";

type HassCallEvent = { data?: { kind?: string; direction?: string; device?: string; peer?: string; event?: string; reason?: string } };
type Hass = { services?: Record<string, Record<string, unknown>>; states: Record<string, any>; hassUrl?: string; callWS?: (msg: any) => Promise<any>; callService?: (domain: string, service: string, data: Record<string, unknown>) => Promise<unknown>; connection?: { subscribeEvents?: (callback: (event: HassCallEvent) => void, type: string) => Promise<() => void> } };

const styles = `:host{display:block;color:var(--primary-text-color,#fff);font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif)}*{box-sizing:border-box}.menu-bar{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,1.25fr) minmax(0,1fr);gap:6px;align-items:stretch;max-width:100%;margin:0 auto 4px;padding:0 4px}.menu,.toggle-group{display:flex;gap:6px;min-width:0}.menu{display:grid;grid-template-columns:repeat(var(--menu-count,1),minmax(0,1fr));min-width:0}.toggle-group{min-width:0}.toggle-group.right{justify-content:flex-start}.menu button,.toggle-group button{display:flex;align-items:center;gap:6px;min-width:0;min-height:46px;border:0;border-radius:10px;padding:8px 10px;background:var(--ha-card-background,#20252b);color:#f5f7fa;font:inherit;font-size:clamp(12px,2vw,18px);white-space:nowrap;cursor:pointer}.menu button{width:100%}.menu button.icon-left,.toggle-group button.icon-left{justify-content:flex-start}.menu button.icon-center,.toggle-group button.icon-center{justify-content:center}.menu button.icon-right,.toggle-group button.icon-right{justify-content:flex-end}.menu button.active{background:var(--primary-color,#03a9f4);color:#fff}.toggle-group button.active{background:var(--toggle-active,var(--success-color,#4caf50));color:#fff}.toggle-group button{flex:1 1 0;max-width:none;overflow:hidden;text-overflow:ellipsis}.toggle-group button span{display:grid;gap:1px;line-height:1.1;min-width:0;overflow:hidden;text-overflow:ellipsis}.toggle-group button small{font-size:.68em;opacity:.82}@media(max-width:700px){.menu-bar{grid-template-columns:1fr 1fr}.menu{grid-column:1/-1;order:-1}.toggle-group{min-width:0}}@media(max-width:420px){.menu-bar{grid-template-columns:1fr}.menu{grid-column:auto}.toggle-group{width:100%}}.wall{display:grid;grid-template-columns:repeat(var(--cols,2),minmax(0,1fr));gap:var(--gap,6px)}.wall.compact .tile{max-width:var(--tile-max-width);margin-inline:auto}.tile{min-width:0;width:100%;position:relative;background:#090b0d;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;height:var(--tile-height,auto);cursor:pointer}.tile img{display:block;width:100%;height:100%;object-fit:contain}.tile.person-detected{outline:3px solid var(--person-glow,#ffc107);outline-offset:-3px;box-shadow:0 0 16px 3px var(--person-glow,#ffc107);z-index:1}.tile[data-detection-animation="soft-pulse"].person-detected{animation:echo-person-pulse 1.8s ease-in-out infinite}.tile[data-detection-animation="beacon"].person-detected{animation:echo-person-pulse .75s ease-in-out infinite}.tile[data-detection-animation="corner"].person-detected{outline:none;box-shadow:none}.person-badge{position:absolute;top:7px;right:7px;padding:3px 7px;border-radius:999px;background:var(--person-glow,#ffc107);color:#111;font-size:clamp(10px,1.3vw,13px);font-weight:700;box-shadow:0 1px 4px #0008}.person-badge[hidden]{display:none}.builder-tile-actions{position:absolute;top:5px;right:5px;z-index:4;display:flex;gap:2px;padding:3px;border-radius:5px;background:rgba(8,15,22,.78);pointer-events:auto}.builder-tile-resize{position:absolute;right:4px;bottom:4px;width:18px;height:18px;z-index:4;cursor:nwse-resize;border-right:2px solid #fff;border-bottom:2px solid #fff;filter:drop-shadow(0 1px 1px #000);opacity:.85}.builder-tile-resize:hover{opacity:1}.builder-tile-actions button{width:22px;height:22px;min-width:22px;padding:0;border:1px solid rgba(255,255,255,.7);border-radius:3px;background:#18232c;color:#fff;font:600 12px/1 Arial;cursor:pointer}.builder-tile-actions button:hover,.builder-tile-actions button:focus-visible{background:#078caf;outline:2px solid #fff;outline-offset:1px}@keyframes echo-person-pulse{50%{outline-color:color-mix(in srgb,var(--person-glow,#ffc107) 35%,transparent);box-shadow:0 0 6px 1px var(--person-glow,#ffc107)}}.label{position:absolute;left:0;right:0;color:#fff;padding:5px 8px;background:linear-gradient(transparent,rgba(0,0,0,.8));font-size:clamp(11px,1.6vw,15px);text-shadow:0 1px 2px #000}.label.top{top:0;bottom:auto;background:linear-gradient(rgba(0,0,0,.8),transparent)}.label.bottom{bottom:0}.label.left{text-align:left}.label.center{text-align:center}.label.right{text-align:right}.label[hidden]{display:none}.empty{padding:16px;text-align:center;opacity:.7}`;

const escapeAttribute = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const localPath = (value: unknown): string | undefined => {
  const path = String(value ?? "").trim();
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\\\\\u0000-\u001f]/.test(path)) return undefined;
  try { const parsed = new URL(path, window.location.origin); return parsed.origin === window.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : undefined; } catch { return undefined; }
};
const stateIcon = (fallback: unknown, entity: unknown, hass?: Hass) => {
  const source = hass?.states?.[String(entity || "")];
  if (!source) return String(fallback || "");
  const supplied = String(source.attributes?.icon || "");
  if (supplied.startsWith("mdi:")) return supplied;
  const weather: Record<string, string> = { sunny: "mdi:weather-sunny", clear: "mdi:weather-sunny", partlycloudy: "mdi:weather-partly-cloudy", cloudy: "mdi:weather-cloudy", rainy: "mdi:weather-rainy", pouring: "mdi:weather-pouring", lightning: "mdi:weather-lightning", lightning_rainy: "mdi:weather-lightning-rainy", snowy: "mdi:weather-snowy", fog: "mdi:weather-fog", windy: "mdi:weather-windy", exceptional: "mdi:weather-hurricane" };
  return weather[String(source.state || "").toLowerCase()] || String(fallback || "");
};
const setMenuVisibility = (element: HTMLElement, config: any) => {
  const menuId = String(config?.menu_id || "");
  if (!menuId) return;
  const apply = (selected = String((window as any).__echoShowActiveMenu || "")) => {
    element.style.display = !selected || selected === menuId ? "" : "none";
  };
  const previous = (element as any).__echoMenuListener;
  if (previous) window.removeEventListener("echo-show-menu-change", previous);
  const listener = (event: Event) => apply(String((event as CustomEvent).detail?.id || ""));
  (element as any).__echoMenuListener = listener;
  window.addEventListener("echo-show-menu-change", listener);
  apply();
};

const menuBarScrollbar = (selector: string) => `
  ${selector}{scrollbar-width:auto}
  ${selector}::-webkit-scrollbar{width:10px}
  ${selector}::-webkit-scrollbar-track{background:#20252b}
  ${selector}::-webkit-scrollbar-thumb{background:#a9b6c2;border:2px solid #20252b;border-radius:8px}
`;

function fitMenuBarLabels(grid: HTMLElement, selector: string) {
      grid.querySelectorAll<HTMLElement>(selector).forEach((button) => {
        const label = button.querySelector<HTMLElement>("span");
        if (!label) return;
        label.style.fontSize = "";
        const compact = button.clientWidth <= 64;
        const available = label.clientWidth;
        const size = parseFloat(getComputedStyle(label).fontSize) || 18;
        const measure = document.createElement("canvas").getContext("2d");
        if (measure) measure.font = `${getComputedStyle(label).fontWeight} ${size}px ${getComputedStyle(label).fontFamily}`;
        const text = (label.textContent || "").trim();
        const measuredText = compact ? text.split(/\s+/).reduce((longest, word) => word.length > longest.length ? word : longest, "") : text;
        const natural = measure?.measureText(measuredText).width || label.scrollWidth;
        if (available > 0 && natural > available) label.style.fontSize = `${Math.max(8, Math.floor(size * available / natural * .94 * 10) / 10)}px`;
      });
}

class EchoMenu extends HTMLElement {
  private config: any = {}; private _hass?: Hass; private running = new Set<string>(); private holdTimers = new Map<string, number>();
  private labelResizeObserver?: ResizeObserver;
  private refreshCallAvailability?: () => void;
  private stopCallTracking?: () => void;
  setConfig(config: any) {
    this.config = config || {};
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    if (!items.some((item: any) => item.path === (window as any).__echoShowActiveMenu)) {
      const initialPath = this.config.active_path || this.config.items?.find((item: any) => item.action !== "navigate")?.path || "";
      (window as any).__echoShowActiveMenu = initialPath;
      window.dispatchEvent(new CustomEvent("echo-show-menu-change", { detail: { id: initialPath } }));
    }
    this.render();
  }
  set hass(value: Hass) {
    this._hass = value;
    if (this.shadowRoot?.querySelector("dialog[open]")) this.refreshCallAvailability?.();
    else this.render();
  }
  connectedCallback() { this.render(); }
  disconnectedCallback() { this.labelResizeObserver?.disconnect(); this.stopCallTracking?.(); }
  private async showCall(item: { call_type?: string; call_device?: string }, trigger: HTMLElement) {
    const devices = echoCallDevices(this._hass?.services?.esphome);
    const sourceKey = String(this.config.call_source || "");
    const normalizedSource = sourceKey.toLowerCase().replace(/-/g, "_");
    const source = devices.find((device) => device.id.toLowerCase() === normalizedSource)
      || devices.find((device) => normalizedSource.endsWith(`_${device.id.toLowerCase()}`));
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Call an Echo");
    dialog.className = "echo-call-dialog";
    dialog.style.setProperty("width", "600px");
    dialog.style.setProperty("min-width", "600px");
    dialog.style.setProperty("max-width", "calc(100% - 24px)");
    dialog.style.setProperty("box-sizing", "border-box");
    const dialogStyle = document.createElement("style");
    dialogStyle.textContent = `
      .echo-call-dialog { box-sizing:border-box; width:600px; min-width:600px; max-width:none; max-height:calc(100% - 24px); margin:auto; padding:12px; overflow-y:auto; color:#f5f7fa; background:#20252b; border:1px solid #64748b; border-radius:12px; font-size:28px; }
      @media (max-width:564px) { .echo-call-dialog { width:calc(100% - 24px); min-width:0; } }
      .echo-call-dialog::backdrop { background:#0c1019b3; }
      .echo-call-dialog h2 { margin:0 0 12px; font-size:40px; line-height:1.15; }
      .echo-call-dialog [role="status"] { margin:0 0 16px; font-size:28px; line-height:1.35; }
      .echo-call-options { display:grid; gap:6px; }
      .echo-call-dialog button { display:block; width:100%; min-height:72px; padding:12px 16px; border:1px solid #718197; border-radius:7px; background:#313c49; color:inherit; font:inherit; font-size:30px; text-align:left; overflow-wrap:anywhere; cursor:pointer; touch-action:manipulation; }
      .echo-call-dialog button small { display:block; margin-top:4px; color:#ffe0a3; font-size:24px; }
      .echo-call-dialog button small[hidden] { display:none; }
      .echo-call-dialog button:hover:not(:disabled) { background:#3b4b5c; }
      .echo-call-dialog button:focus-visible { outline:3px solid #9ddcf5; outline-offset:2px; }
      .echo-call-dialog button:disabled { background:#262d35; cursor:default; }
      .echo-call-dialog .echo-call-close { width:auto; min-width:136px; min-height:72px; margin-top:16px; background:transparent; font-size:28px; text-align:center; }
    `;
    const heading = document.createElement("h2");
    heading.textContent = "Call an Echo";
    const status = document.createElement("div");
    status.setAttribute("role", "status");
    const options = document.createElement("div");
    options.className = "echo-call-options";
    const createButton = (label: string, action: () => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", action);
      return button;
    };
    const close = createButton("Close", () => dialog.close());
    close.className = "echo-call-close";
    dialog.append(dialogStyle, heading, status, options, close);
    dialog.addEventListener("close", () => {
      this.stopCallTracking?.();
      this.refreshCallAvailability = undefined;
      dialog.remove();
      trigger.focus();
    }, { once: true });
    this.shadowRoot!.append(dialog);
    dialog.showModal();
    if (item.call_type === "video" || !source) {
      status.textContent = item.call_type === "video" ? "Video calls are unavailable." : "Voice calling is unavailable on this Echo.";
      return;
    }
    status.textContent = "Finding Echos…";
    const registry = await this._hass?.callWS?.({ type: "config/device_registry/list" }).catch(() => []);
    if (!dialog.open || !dialog.isConnected) return;
    const peers = echoCallDevices(this._hass?.services?.esphome, Array.isArray(registry) ? registry : []).filter((device) => device.id !== source.id);
    const fixedKey = String(item.call_device || "").toLowerCase().replace(/-/g, "_");
    const fixed = peers.find((device) => device.id.toLowerCase() === fixedKey);
    const choices = item.call_device ? (fixed ? [fixed] : []) : peers;
    status.textContent = choices.length ? "Choose an Echo to call." : "No matching Echo is available.";
    const rows: Array<{ peer: (typeof peers)[number]; button: HTMLButtonElement; note: HTMLElement }> = [];
    let pending = false;
    const updateAvailability = () => {
      for (const { peer, button, note } of rows) {
        const availability = echoCallAvailability(this._hass?.states || {}, peer.id);
        button.disabled = pending || availability.blocked;
        note.hidden = !availability.label;
        note.textContent = availability.label;
      }
    };
    this.refreshCallAvailability = updateAvailability;
    const call = async (target: (typeof peers)[number]) => {
      const hass = this._hass;
      if (!hass?.callService || pending) return;
      const availability = echoCallAvailability(hass.states, target.id);
      if (availability.blocked) {
        status.textContent = `${target.name}: ${availability.label}.`;
        updateAvailability();
        return;
      }
      pending = true;
      updateAvailability();
      status.textContent = `Calling ${target.name}…`;
      let unsub: (() => void) | undefined;
      let timeout: number | undefined;
      const stop = () => {
        if (timeout !== undefined) window.clearTimeout(timeout);
        unsub?.();
        if (this.stopCallTracking === stop) this.stopCallTracking = undefined;
      };
      const finish = (message: string) => {
        stop();
        pending = false;
        status.textContent = message;
        updateAvailability();
      };
      this.stopCallTracking = stop;
      try {
        unsub = await hass.connection?.subscribeEvents?.(({ data }) => {
          if (!data || data.kind !== "intercom" || data.direction !== "outgoing" ||
            !matchesEchoCallNode(data.device, source.id) || !matchesEchoCallNode(data.peer, target.id)) return;
          if (data.event === "ringing") status.textContent = `${target.name} is ringing…`;
          if (data.event === "answered") dialog.close();
          if (data.event === "not_answered" || data.event === "declined" || data.event === "ended") {
            const reason = data.reason;
            const detail = reason === "do not disturb" ? "Do Not Disturb is on"
              : reason === "busy" ? "Echo is busy"
              : reason === "declined" || data.event === "declined" ? "Declined or unanswered"
              : reason === "failed" ? "Echo could not be reached" : "Call ended without an answer";
            finish(`${target.name}: ${detail}.`);
          }
        }, "esphome.techo5_phone").catch(() => undefined);
        if (!dialog.open || !dialog.isConnected) { stop(); return; }
        timeout = window.setTimeout(() => finish(`No call result received for ${target.name}.`), 45000);
        await hass.callService("esphome", source.service, { device: target.name });
      } catch {
        if (dialog.open && pending) finish(`Could not call ${target.name}. Check that the Echo is online and accepting calls.`);
      }
    };
    for (const peer of choices) {
      const button = createButton(peer.name, () => { void call(peer); });
      const note = document.createElement("small");
      button.append(note);
      rows.push({ peer, button, note });
      options.append(button);
    }
    updateAvailability();
    if (fixed) void call(fixed);
    else rows.find(({ button }) => !button.disabled)?.button.focus();
  }
  private render() {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    const root = this.shadowRoot ?? this.attachShadow({mode:'open'});
    const toggles = Array.isArray(this.config.toggles) ? this.config.toggles : [];
    const statuses = Array.isArray(this.config.statuses) ? this.config.statuses : [];
    const statsLayout = this.config.stats_layout || {};
    const ids = [...statuses.map((item: any) => `status:${item.id}`), ...items.map((item: any) => `menu:${item.path}`), ...toggles.map((item: any) => `toggle:${item.id}`)];
    const { columns, rows, positions } = menuBarGrid(ids, statsLayout);
    const headerCell = (id: string, kind: string, content: string) => {
      const layout = positions[id];
      const column = `${layout.column} / span ${layout.width}`;
      const row = `${layout.row} / span ${layout.height}`;
      const readingOrder = (layout.row - 1) * columns + layout.column;
      return `<div class="header-grid-item kind-${kind}" data-header-item="${escapeAttribute(id)}" style="grid-column:${column};grid-row:${row};--header-reading-order:${readingOrder}">${content}</div>`;
    };
    const statusMarkup = statuses.map((status: any) => {
      const value = status.type === "call" ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(new Date()) : String(this._hass?.states?.[status.entity]?.state || "—");
      const unit = status.type === "entity" ? String(this._hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
      const icon = stateIcon(status.icon, status.icon_entity, this._hass);
      const content = `<button type="button" class="echo-status" data-status-id="${escapeAttribute(status.id)}" data-status-action="${escapeAttribute(status.action)}" data-destination="${escapeAttribute(status.destination)}" data-service="${escapeAttribute(status.service)}">${icon ? `<ha-icon icon="${escapeAttribute(icon)}"></ha-icon>` : ""}<span>${escapeAttribute(status.label ? `${status.label} ` : "")}${escapeAttribute(value)}${unit ? ` ${escapeAttribute(unit)}` : ""}</span></button>`;
      return headerCell(`status:${status.id}`, "status", content);
    }).join("");
    const menuMarkup = items.map((item: any) => {
      const iconPlacement = item.icon_placement === "center" || item.icon_placement === "right" ? item.icon_placement : "left";
      const itemLayout = statsLayout.item_layouts?.[`menu:${item.path}`] || {};
      const icon = stateIcon(item.icon, item.icon_entity, this._hass);
      const active = item.action !== "navigate" && item.path === this.config.active_path;
      const style = `font-size:${Math.max(12, Math.min(28, Number(itemLayout.font_size) || 18))}px;color:${/^#[0-9a-f]{6}$/i.test(String(itemLayout.color || "")) ? itemLayout.color : "#f5f7fa"};${itemLayout.alignment ? `justify-content:${itemLayout.alignment === "center" ? "center" : itemLayout.alignment === "right" ? "flex-end" : "flex-start"};` : ""}`;
      const content = `<button type="button" data-path="${escapeAttribute(item.path)}" data-action="${item.action || "view"}" data-destination="${escapeAttribute(item.destination)}" class="${active ? "active " : ""}icon-${iconPlacement}" style="${style}">${icon ? `<ha-icon icon="${escapeAttribute(icon)}"></ha-icon>` : ""}<span>${escapeAttribute(item.label || item.path)}</span></button>`;
      return headerCell(`menu:${item.path}`, "menu", content);
    }).join("");
    const toggleMarkup = toggles.map((toggle: any) => {
      const state = this._hass?.states?.[toggle.state_entity];
      if (toggle.hide_unavailable && (!state || ["unavailable", "unknown"].includes(String(state.state)))) return "";
      const active = ["on", "true", "home", "open", "active"].includes(String(state?.state || "").toLowerCase());
      const label = active ? (toggle.on_label || toggle.label) : (toggle.off_label || toggle.label);
      const running = this.running.has(String(toggle.id));
      const iconPlacement = toggle.icon_placement === "center" || toggle.icon_placement === "right" ? toggle.icon_placement : "left";
      const icon = stateIcon(toggle.icon, toggle.icon_entity, this._hass);
      const content = `<button type="button" data-toggle-id="${escapeAttribute(toggle.id)}" class="${active ? "active " : ""}icon-${iconPlacement}" aria-pressed="${active}" ${running ? "disabled" : ""} style="--toggle-active:${escapeAttribute(toggle.active_color || "var(--success-color,#4caf50)")}" title="${escapeAttribute(toggle.last_status || "")}">${icon ? `<ha-icon icon="${escapeAttribute(icon)}"></ha-icon>` : ""}<span>${escapeAttribute(running ? "Working…" : label)}${toggle.subtitle ? `<small>${escapeAttribute(toggle.subtitle)}</small>` : ""}</span></button>`;
      return headerCell(`toggle:${toggle.id}`, "toggle", content);
    }).join("");
    const scrolling = statsLayout.overflow === "scroll";
    const gridHeight = rows * 46 + Math.max(0, rows - 1) * 4;
    root.innerHTML = `<style>${styles}${scrolling ? menuBarScrollbar(".header-grid") : ""}.menu-bar{display:block}.header-grid{display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-template-rows:repeat(${rows},46px);grid-auto-rows:46px;gap:4px;width:100%;max-height:${gridHeight}px;overflow-y:${scrolling ? "auto" : "hidden"};overflow-x:hidden;scrollbar-width:${scrolling ? "auto" : "none"};align-content:start}.header-grid-item{position:relative;display:flex;align-items:stretch;min-width:0;min-height:0;height:100%;overflow:hidden}.header-grid-item>button{box-sizing:border-box;display:flex;align-items:center;align-self:stretch;gap:6px;min-width:0;width:100%;height:100%;min-height:0;margin:0;padding:8px 10px;border:0;border-radius:10px;background:var(--ha-card-background,#20252b);color:#f5f7fa;font:inherit;font-size:clamp(12px,2vw,18px);line-height:1.2;white-space:nowrap;justify-content:flex-start;overflow:hidden;cursor:pointer}.header-grid-item>button>ha-icon,.header-grid-item>button>span{align-self:center}.header-grid-item>button>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.header-grid-item.kind-status>button{background:var(--ha-card-background,#20252b);padding-left:14px;gap:8px}.header-grid-item.kind-menu>button.active{background:${/^#[0-9a-f]{6}$/i.test(String(this.config.active_color || "")) ? this.config.active_color : "var(--primary-color,#03a9f4)"}}.header-grid-item.kind-toggle>button{background:var(--ha-card-background,#20252b)}.header-grid-item.kind-toggle>button.active{background:var(--toggle-active,var(--success-color,#4caf50))}</style><div class="menu-bar"><div class="header-grid" style="--header-columns:${columns};--header-rows:${rows}" aria-label="Menu bar stats and headings">${statusMarkup}<nav class="menu" aria-label="Dashboard navigation" style="display:contents">${menuMarkup}</nav>${toggleMarkup}</div></div>`;
    const compactMenuStyles = document.createElement("style");
      compactMenuStyles.textContent = `.header-grid-item{container-type:inline-size}@container (max-width:64px){.header-grid-item>button{flex-direction:row;justify-content:center;gap:2px;padding:1px;white-space:normal;text-align:center}.header-grid-item>button>ha-icon{width:12px;height:12px}.header-grid-item>button>span{display:-webkit-box;flex:1 1 0%;min-width:0;max-width:100%;white-space:normal;overflow:hidden;text-overflow:clip;overflow-wrap:anywhere;word-break:normal;text-align:center;font-size:8px;line-height:1.05;-webkit-box-orient:vertical;-webkit-line-clamp:3}}`;
    compactMenuStyles.textContent += `
      @media (max-width:601px) {
        .header-grid {
          display:flex; max-height:none; overflow-x:auto; overflow-y:hidden;
          align-items:stretch; scrollbar-width:thin;
        }
        .header-grid-item {
          order:var(--header-reading-order); container-type:normal;
          flex:1 0 auto; height:46px; overflow:visible;
        }
        .header-grid-item > button,
        .header-grid-item.kind-status > button {
          gap:4px; padding:4px 6px; justify-content:center; font-size:13px!important;
        }
        .header-grid-item > button > ha-icon {
          --mdc-icon-size:16px; flex:none; width:16px; height:16px;
        }
        .header-grid-item > button > span {
          flex:none; font-size:inherit!important; white-space:nowrap;
        }
      }
    `;
    root.appendChild(compactMenuStyles);
    this.labelResizeObserver?.disconnect();
    const menu = root.querySelector<HTMLElement>(".header-grid")!;
    const fitLabels = () => fitMenuBarLabels(menu, ".menu button, .echo-status");
    this.labelResizeObserver = new ResizeObserver(fitLabels);
    this.labelResizeObserver.observe(menu);
    requestAnimationFrame(fitLabels);
    root.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => {
      const element = button as HTMLElement;
      const toggle = toggles.find((item: any) => String(item.id) === String(element.dataset.toggleId || ""));
      if (toggle) {
        const active = ["on", "true", "home", "open", "active"].includes(String(this._hass?.states?.[toggle.state_entity]?.state || "").toLowerCase());
        if (active && toggle.off_long_press) return;
        void this.runToggle(toggle, active); return;
      }
      const calledStatus = statuses.find((status: any) => String(status.id) === String(element.dataset.statusId || ""));
      if (calledStatus?.type === "call") { void this.showCall(calledStatus, element); return; }
      if (element.dataset.statusAction === "navigate") { const destination=localPath(element.dataset.destination); if(destination) window.location.assign(destination); return; }
      if (element.dataset.statusAction === "service") { const [domain,service]=String(element.dataset.service||"").split("."); if(domain&&service) void this._hass?.callService?.(domain,service,{}); return; }
      const path = element.dataset.path || '';
      const destination = element.dataset.action === "navigate"
        ? localPath(element.dataset.destination)
        : undefined;
      if (element.dataset.action === "navigate" && !destination) return;
      if (destination) { window.location.assign(destination); return; }
      // Echo menus are a local card switch, not a Lovelace view navigation.
      // Keeping the Home Assistant route unchanged avoids the visible view
      // transition (and its occasional loading flash) on the Echo display.
      (window as any).__echoShowActiveMenu = path;
      window.dispatchEvent(new CustomEvent("echo-show-menu-change", { detail: { id: path } }));
      this.config = { ...this.config, active_path: path };
      this.render();
    }));
    root.querySelectorAll<HTMLElement>("[data-toggle-id]").forEach((button) => {
      button.addEventListener("pointerdown", () => {
        const toggle = toggles.find((item: any) => String(item.id) === String(button.dataset.toggleId || ""));
        const active = ["on", "true", "home", "open", "active"].includes(String(this._hass?.states?.[toggle?.state_entity]?.state || "").toLowerCase());
        if (!toggle?.off_long_press || !active) return;
        const id = String(toggle.id);
        this.holdTimers.set(id, window.setTimeout(() => { this.holdTimers.delete(id); void this.runToggle(toggle, true); }, 700));
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((event) => button.addEventListener(event, () => {
        const id = String(button.dataset.toggleId || ""); const timer = this.holdTimers.get(id); if (timer) window.clearTimeout(timer); this.holdTimers.delete(id);
      }));
    });
  }
  private async runToggle(toggle: any, active: boolean) {
    const id = String(toggle.id || "");
    if (this.running.has(id)) return;
    if (toggle.confirm && !window.confirm(`${active ? "Turn off" : "Turn on"} ${toggle.label || "this control"}?`)) return;
    this.running.add(id); this.render();
    try {
      const target = String(active ? toggle.off_target : toggle.on_target || "").trim();
      if (target) await this._hass?.callService?.(toggle.type === "automation" ? "automation" : "script", toggle.type === "automation" ? "trigger" : "turn_on", { entity_id: target });
      if (toggle.sync_state !== false && toggle.state_entity) {
      const [domain] = String(toggle.state_entity).split(".", 1);
      if (domain) await this._hass?.callService?.(domain, active ? "turn_off" : "turn_on", { entity_id: toggle.state_entity });
      }
      toggle.last_status = active ? "Turned off" : "Turned on";
    } catch (error) {
      toggle.last_status = `Action failed: ${String(error)}`;
    } finally {
      this.running.delete(id); this.render();
    }
  }
}

class EchoCameraTile extends HTMLElement {
  private config: any = {};
  private _hass?: Hass;
  private timer?: number;
  private lastRefreshByEntity = new Map<string, number>();
  private imageFailures = new Map<string, number>();

  setConfig(config: any) {
    this.config = config;
    this.lastRefreshByEntity.clear();
    this.imageFailures.clear();
    this.render();
  }

  set hass(value: Hass) {
    this._hass = value;
    this.updateDetectionStates();
    this.refresh();
  }

  connectedCallback() {
    this.refresh();
    this.timer = window.setInterval(() => this.refresh(), 100);
  }

  disconnectedCallback() {
    window.clearInterval(this.timer);
  }

  private cameras() { return [this.config.camera]; }

  private render() {
    const camera = this.config.camera;
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${styles}
      :host,.tile{height:100%;min-height:0}
      .tile{aspect-ratio:auto}
      .tile img{object-fit:cover;transform:translate(var(--camera-offset-x),var(--camera-offset-y)) scale(var(--camera-zoom));transform-origin:center}
      .tile.fit-contain img{object-fit:contain}
      .tile.offline{background:#171a1f}
      .tile.offline img,.tile.offline .label{display:none}
      .tile.offline::after{content:'Offline';position:absolute;top:4px;left:6px;color:#c7cbd1;font-size:clamp(10px,1.2vw,16px);font-weight:600}
      @media (max-width:601px) {
        .tile {container-type:inline-size}
        .tile .label {padding:4px 2px; font-size:11px; line-height:1.15; overflow-wrap:anywhere}
        .tile.offline .label:not([hidden]) {display:block}
        @container (max-width:56px) {
          .tile .label {font-size:10px}
        }
      }
    </style>`;
    const overlay = camera.name_overlay || {};
    const fit = camera.fit || overlay.fit;
    const tile = document.createElement('article');
    tile.className = fit === 'contain' ? 'tile fit-contain' : 'tile';
    tile.dataset.entity = camera.entity;
    tile.style.setProperty('--camera-zoom', String(Math.max(100, Math.min(300, Number(camera.zoom || overlay.zoom || 100))) / 100));
    tile.style.setProperty('--camera-offset-x', `${Math.max(-100, Math.min(100, Number(camera.offset_x ?? overlay.offset_x ?? 0)))}%`);
    tile.style.setProperty('--camera-offset-y', `${Math.max(-100, Math.min(100, Number(camera.offset_y ?? overlay.offset_y ?? 0)))}%`);
    const image = document.createElement('img');
    image.alt = camera.label || camera.entity;
    const badge = document.createElement('span');
    badge.className = 'person-badge';
    badge.hidden = true;
    const label = document.createElement('span');
    const horizontal = overlay.horizontal === 'center' || overlay.horizontal === 'right' ? overlay.horizontal : 'left';
    label.className = `label ${overlay.vertical === 'top' ? 'top' : 'bottom'} ${horizontal}`;
    label.hidden = overlay.show === false;
    label.textContent = image.alt;
    tile.append(image, badge, label);
    tile.addEventListener('click', () => {
      if (!tile.classList.contains('offline')) this.openNativeFeed(camera);
    });
    root.appendChild(tile);
    this.updateDetectionStates();
    this.refresh();
  }

  private updateDetectionStates() {
    const root = this.shadowRoot;
    if (!root) return;
    const types = Array.isArray(this.config.detection_types) ? this.config.detection_types : [];
    for (const tile of Array.from(root.querySelectorAll<HTMLElement>('.tile'))) {
      const camera = this.cameras().find((item: any) => item.entity === tile.dataset.entity);
      const detection = (Array.isArray(camera?.detections) ? camera.detections : []).find((candidate: any) => {
        const state = this._hass?.states?.[candidate.entity]?.state;
        const numericState = Number(state);
        return state === 'on' || (Number.isFinite(numericState) && numericState > 0);
      });
      const appearance = types.find((type: any) => type.id === detection?.type_id) || {};
      const animation = ["solid", "soft-pulse", "beacon", "corner", "glow-badge", "none"].includes(appearance.animation) ? appearance.animation : "soft-pulse";
      const detected = Boolean(detection);
      tile.dataset.detectionAnimation = animation;
      tile.style.setProperty('--person-glow', /^#[0-9a-f]{6}$/i.test(String(appearance.color || "")) ? String(appearance.color) : '#ffc107');
      tile.classList.toggle('person-detected', detected && animation !== 'none');
      const badge = tile.querySelector<HTMLElement>('.person-badge');
      const showBadge = detected && (appearance.show_badge === true || animation === 'corner' || animation === 'glow-badge');
      if (badge) { badge.hidden = !showBadge; badge.textContent = String(appearance.badge_text || appearance.label || 'Detection'); }
    }
  }
  private openNativeFeed(camera: any) {
    const service = String(camera?.native_camera_service || '');
    if (!service || !camera?.entity) return;
    const services = (this._hass as any)?.services?.esphome || {};
    // Prefer the Echo-native viewer when the integration exposes it. Otherwise
    // fall back to Home Assistant's camera more-info view instead of calling a
    // missing ESPHome action (which used to produce an action-not-found error).
    const suffix = '_home_show_camera';
    const normalizedService = service.replace(/^spare_room_/, '');
    const resolvedService = services[service]
      ? service
      : Object.keys(services).find((name) => name.endsWith(suffix) && service.endsWith(name))
        || (normalizedService !== service ? normalizedService : undefined);
    if (resolvedService) {
      void this._hass?.callService?.('esphome', resolvedService, { entity: camera.entity, seconds: 30 });
      return;
    }
    this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: camera.entity } }));
  }
  private refresh() {
    if (!this._hass || !this.shadowRoot) return;
    for (const tile of Array.from(this.shadowRoot.querySelectorAll<HTMLElement>('.tile'))) {
      const entity = tile.dataset.entity;
      if (!entity) continue;
      const img = tile.querySelector('img');
      if (!img) continue;
      const camera = this.cameras().find((item: any) => item.entity === entity);
      const state = String(this._hass.states[entity]?.state || '').toLowerCase();
      const source = this._hass.states[entity]?.attributes?.entity_picture;
      const healthEntity = entity.startsWith('camera.') ? `sensor.${entity.slice(7)}_camera_fps` : '';
      const healthState = healthEntity ? this._hass.states[healthEntity]?.state : undefined;
      const healthKnown = healthState !== undefined;
      const healthOffline = healthKnown && (!Number.isFinite(Number(healthState)) || Number(healthState) <= 0);
      if (!source || state === 'unavailable' || state === 'unknown' || healthOffline) {
        img.removeAttribute('src'); img.dataset.loading = '0'; tile.classList.add('offline'); tile.dataset.imageError = '1';
        continue;
      }
      if (img.dataset.loading === '1') continue;
      const refreshInterval = Math.max(100, Number(camera?.refresh_interval || this.config.refresh_interval || 5000));
      const now = Date.now();
      if (now - (this.lastRefreshByEntity.get(entity) || 0) < refreshInterval) continue;
      this.lastRefreshByEntity.set(entity, now);
      const width = Math.max(240, Math.round(tile.clientWidth * Math.min(window.devicePixelRatio || 1, 2)));
      const url = new URL(source, window.location.origin);
      url.searchParams.set('width', String(width));
      url.searchParams.set('_', String(Date.now()));
      img.dataset.loading = '1';
      const next = new Image();
      next.onload = () => {
        const currentState = String(this._hass?.states?.[entity]?.state || '').toLowerCase();
        const currentSource = this._hass?.states?.[entity]?.attributes?.entity_picture;
        const currentHealth = healthEntity ? this._hass?.states?.[healthEntity]?.state : undefined;
        const currentHealthOffline = currentHealth !== undefined && (!Number.isFinite(Number(currentHealth)) || Number(currentHealth) <= 0);
        if (!currentSource || currentState === 'unavailable' || currentState === 'unknown' || currentHealthOffline) {
          img.removeAttribute('src'); img.dataset.loading = '0'; tile.classList.add('offline'); tile.dataset.imageError = '1'; return;
        }
        img.src = next.src;
        tile.classList.remove('offline');
        this.imageFailures.delete(entity);
        delete tile.dataset.imageError;
        img.dataset.loading = '0';
      };
      next.onerror = () => {
        const failures = (this.imageFailures.get(entity) || 0) + 1;
        this.imageFailures.set(entity, failures);
        if (failures >= 2) { img.removeAttribute('src'); tile.classList.add('offline'); }
        tile.dataset.imageError = '1';
        img.dataset.loading = '0';
      };
      next.src = url.toString();
    }
  }
}

if (!customElements.get('echo-menu')) customElements.define('echo-menu', EchoMenu);
if (!customElements.get('echo-camera-tile')) customElements.define('echo-camera-tile', EchoCameraTile);

class EchoLightControls extends HTMLElement {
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
if (!customElements.get('echo-light-controls')) customElements.define('echo-light-controls', EchoLightControls);

class EchoTemperatureReadings extends HTMLElement {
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
if (!customElements.get('echo-temperature-readings')) customElements.define('echo-temperature-readings', EchoTemperatureReadings);

/** Renders saved Lovelace cards in an adaptive Echo-sized grid without changing their configurations. */
class EchoCardLayout extends HTMLElement {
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

export type CanvasPosition = { row: number; column: number; width: number; height: number };

function gridTrackStarts(template: string, gap: string) {
  const starts = [0];
  for (const track of template.matchAll(/([\d.]+)px/g)) starts.push(starts[starts.length - 1] + Number(track[1]) + (parseFloat(gap) || 0));
  return starts;
}

/** A single shared canvas for mixed cameras, controls, sensors and Lovelace cards. */
class EchoMenuCanvas extends HTMLElement {
  private config: any = {};
  private headerLabelObserver?: ResizeObserver;
  private gridGuideObserver?: ResizeObserver;
  private _hass?: Hass;
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  getGridPlacement() {
    const canvas = this.shadowRoot?.querySelector<HTMLElement>(".canvas");
    if (!canvas?.getBoundingClientRect().width) return undefined;
    const style = getComputedStyle(canvas);
    const bounds = canvas.getBoundingClientRect();
    const left = bounds.left + (parseFloat(style.paddingLeft) || 0);
    const top = bounds.top + (parseFloat(style.paddingTop) || 0);
    const columns = gridTrackStarts(style.gridTemplateColumns, style.columnGap);
    const rows = gridTrackStarts(style.gridTemplateRows, style.rowGap);
    const trackAt = (starts: number[], offset: number) => Math.max(0, starts.findIndex((start) => start >= offset - 0.5)) + 1;
    const positions: Record<string, CanvasPosition> = {};
    for (const tile of Array.from(canvas.querySelectorAll<HTMLElement>("[data-canvas-item]"))) {
      const rect = tile.getBoundingClientRect();
      positions[tile.dataset.canvasItem!] = {
        column: trackAt(columns, rect.left - left), row: trackAt(rows, rect.top - top),
        width: Number(tile.dataset.canvasWidth) || 1, height: Number(tile.dataset.canvasHeight) || 1,
      };
    }
    return { columns: columns.length - 1, rows: rows.length - 1, positions };
  }
  updateItemPositions(positions: Record<string, CanvasPosition>) {
    const items = this.config.items.map((item: any) => positions[item.id]
      ? { ...item, layout: { ...item.layout, ...positions[item.id] } } : item);
    this.config = { ...this.config, items };
    this.shadowRoot?.querySelectorAll<HTMLElement>("[data-canvas-item]").forEach((tile) => {
      const position = positions[tile.dataset.canvasItem || ""];
      if (position) {
        const area = `${position.row} / ${position.column} / span ${position.height} / span ${position.width}`;
        if (tile.style.gridArea !== area) tile.style.gridArea = area;
      }
    });
  }
  updateItemLayout(id: string, width: number, height: number): { width: number; height: number } | undefined {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    const existing = items.find((item: any) => String(item?.id || "") === id);
    const tile = this.shadowRoot?.querySelector<HTMLElement>(`.item[data-canvas-item="${CSS.escape(id)}"]`);
    if (!existing || !tile) return;

    const columns = Math.max(1, Math.min(this.config.header_grid ? MENU_BAR_MAX_COLUMNS : 10, Number(this.config.columns) || 3));
    const requestedWidth = Math.max(1, Math.min(columns, Math.round(width) || 1));
    const requestedHeight = tileRowSpan(height, this.config.max_item_height);
    const startColumn = Math.max(1, Number(tile.style.gridColumn.match(/^(\d+)\s*\//)?.[1]) || Number(existing.layout?.column) || 1);
    const startRow = Math.max(1, Number(tile.style.gridRow.match(/^(\d+)\s*\//)?.[1]) || Number(existing.layout?.row) || 1);
    const overlaps = (a: { row: number; column: number; width: number; height: number }, b: { row: number; column: number; width: number; height: number }) =>
      a.column < b.column + b.width && a.column + a.width > b.column && a.row < b.row + b.height && a.row + a.height > b.row;
    const siblingPositions: CanvasPosition[] = Array.from(this.shadowRoot?.querySelectorAll<HTMLElement>('.canvas > .item') || [])
      .filter((candidate) => candidate !== tile)
      .map((candidate) => ({
        row: Math.max(1, Number(candidate.style.gridRow.match(/^(\d+)\s*\//)?.[1]) || Number(items.find((item: any) => String(item?.id || "") === candidate.dataset.canvasItem)?.layout?.row) || 1),
        column: Math.max(1, Number(candidate.style.gridColumn.match(/^(\d+)\s*\//)?.[1]) || Number(items.find((item: any) => String(item?.id || "") === candidate.dataset.canvasItem)?.layout?.column) || 1),
        width: Math.max(1, Number(candidate.dataset.canvasWidth) || 1),
        height: Math.max(1, Number(candidate.dataset.canvasHeight) || 1),
      }));
    let nextWidth = requestedWidth;
    let nextHeight = requestedHeight;
    // A resize must never create an overlap with a camera, card, light, or sensor.
    // Prefer the largest rectangle that fits, preserving the requested width when possible.
    if (siblingPositions.some((position) => overlaps({ row: startRow, column: startColumn, width: nextWidth, height: nextHeight }, position))) {
      let found: { width: number; height: number } | undefined;
      for (let candidateHeight = requestedHeight; candidateHeight >= 1 && !found; candidateHeight--) {
        for (let candidateWidth = requestedWidth; candidateWidth >= 1; candidateWidth--) {
          const candidate = { row: startRow, column: startColumn, width: candidateWidth, height: candidateHeight };
          if (!siblingPositions.some((position) => overlaps(candidate, position))) { found = { width: candidateWidth, height: candidateHeight }; break; }
        }
      }
      if (found) { nextWidth = found.width; nextHeight = found.height; }
    }
    const nextItem = { ...existing, width: nextWidth, height: nextHeight, layout: { ...(existing.layout || {}), width: nextWidth, height: nextHeight } };
    this.config = { ...this.config, items: items.map((item: any) => item === existing ? nextItem : item) };
    tile.dataset.canvasWidth = String(nextWidth);
    tile.dataset.canvasHeight = String(nextHeight);

    const columnStart = Number(tile.style.gridColumn.match(/^(\d+)\s*\//)?.[1]);
    const rowStart = Number(tile.style.gridRow.match(/^(\d+)\s*\//)?.[1]);
    tile.style.gridColumn = columnStart ? `${columnStart} / span ${nextWidth}` : `span ${nextWidth}`;
    tile.style.gridRow = rowStart ? `${rowStart} / span ${nextHeight}` : `span ${nextHeight}`;

    const rows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(this.config.rows) || 0));
    const naturalCardSizing = this.config.builder_controls === true && this.config.content_overflow === "scroll" && rows === 0;
    const sizeCardToContent = naturalCardSizing && nextItem.kind === "card" && nextHeight === 1;
    tile.style.height = sizeCardToContent ? "auto" : "100%";
    tile.style.alignSelf = sizeCardToContent ? "start" : "";
    tile.style.overflow = sizeCardToContent ? "visible" : "hidden";

    // A resized Lovelace card may need its own width/height hints. Reconfigure
    // only that card; camera feeds and every sibling retain their live DOM.
    if (nextItem.kind === "card") {
      const child = tile.querySelector<HTMLElement & { setConfig?: (config: unknown) => void; hass?: Hass }>("[data-canvas-child]");
      if (child?.setConfig) {
        child.setConfig({ cards: [{ ...nextItem.card, width: nextWidth, height: nextHeight }], columns: 1, natural_size: sizeCardToContent, fit_size: this.config.content_overflow === "fit" });
        child.hass = this._hass;
      }
    }
    return { width: nextWidth, height: nextHeight };
  }
  set hass(value: Hass) {
    this._hass = value;
    if (this.config.header_grid) { this.refreshHeaderStats(); return; }
    this.shadowRoot?.querySelectorAll<any>("[data-canvas-child]").forEach((child) => { child.hass = value; });
  }
  private refreshHeaderStats() {
    const items = Array.isArray(this.config.items) ? this.config.items : [];
    this.shadowRoot?.querySelectorAll<HTMLElement>('.item[data-canvas-kind="menu-stat"]').forEach((tile) => {
      const item = items.find((entry: any) => String(entry?.id || "") === tile.dataset.canvasItem);
      const status = item?.status;
      const label = tile.querySelector<HTMLElement>(".header-canvas-tile > span");
      if (!status || !label) return;
      const isCallStatus = status.type === "call" || Object.prototype.hasOwnProperty.call(status, "call_device") || /^call(?:\s|$)/i.test(String(status.label || item.label || "").trim());
      const value = isCallStatus ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(new Date()) : String(this._hass?.states?.[status.entity]?.state || "—");
      const unit = status.type === "entity" ? String(this._hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
      label.textContent = `${status.label ? `${status.label} ` : ""}${value}${unit ? ` ${unit}` : ""}`;
      if (isCallStatus) label.textContent = label.textContent.replace(/\s*[—-]\s*$/, "");
    });
  }
  connectedCallback() { this.render(); }
  disconnectedCallback() {
    this.headerLabelObserver?.disconnect();
    this.gridGuideObserver?.disconnect();
  }
  private render() {
    this.headerLabelObserver?.disconnect();
    this.gridGuideObserver?.disconnect();
    const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const scrolling = this.config.content_overflow === "scroll";
    // Menu canvases use the same configurable grid as the builder controls.
    // The old six-column cap meant selecting 7–10 columns appeared to save,
    // but the rendered canvas silently stayed at six.
    const maxColumns = this.config.header_grid ? MENU_BAR_MAX_COLUMNS : 10;
    const columns = Math.max(1, Math.min(maxColumns, Number(this.config.columns) || 3));
    const rows = Math.max(0, Math.min(MAX_CONTENT_GRID_ROWS, Number(this.config.rows) || 0));
    const rowHeight = Math.max(32, Math.min(256, Number(this.config.cell_height) || 128));
    const gridGap = Math.max(0, Math.min(16, Number(this.config.gap) || 8));
    const naturalCardSizing = this.config.builder_controls === true && scrolling && rows === 0;
    const items = Array.isArray(this.config.items) ? this.config.items : [];
     root.innerHTML = `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "visible" : "hidden"}}.shell{width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "auto" : "hidden"};scrollbar-width:${scrolling ? "thin" : "none"}}.canvas{display:grid;width:100%;max-width:100%;min-width:0;box-sizing:border-box;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-auto-rows:minmax(${rowHeight}px,auto);gap:${gridGap}px;padding:0 4px;align-items:stretch}.item{container-type:inline-size;min-width:0;max-width:100%;width:100%;height:100%;min-height:${rowHeight}px;box-sizing:border-box;overflow:hidden;border-radius:10px}.item>[data-canvas-child]{display:block;width:100%;height:100%;min-height:100%;min-width:0;max-width:100%}:host([data-fit-preview]){height:100%!important;min-height:0}:host([data-fit-preview]) .shell,:host([data-fit-preview]) .canvas{height:100%;min-height:0}:host([data-fit-preview]) .canvas{grid-auto-rows:minmax(0,1fr)}:host([data-fit-preview]) .item{min-height:0!important}.item > .header-canvas-tile{box-sizing:border-box;display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;align-self:stretch;justify-content:center;gap:6px;line-height:1;width:100%;height:100%;min-height:0;margin:0;padding:4px 8px;background:#20252b;color:#f5f7fa;font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif);font-size:clamp(12px,2vw,18px);font-weight:400;border-radius:10px;overflow:hidden}.header-canvas-tile>span{display:block;flex:0 1 auto;align-self:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1}.header-canvas-tile.active{background:var(--primary-color,#03a9f4);color:#fff}.header-canvas-tile.kind-stat{justify-content:flex-start}.header-canvas-tile.has-icon{display:grid;grid-template-columns:24px minmax(0,1fr);justify-content:start}.header-canvas-tile.kind-heading{font-size:clamp(12px,2vw,18px)}.header-canvas-tile>svg,.header-canvas-tile>ha-icon{align-self:center;width:24px;height:24px;flex:none}.canvas-settings-cog{position:absolute;top:50%;right:calc(50% - 26px);transform:translateY(-50%);z-index:5;display:grid;place-items:center;box-sizing:border-box;width:24px;height:24px;padding:0;border:1px solid #fff;border-radius:5px;background:#17212dd9;color:#fff;line-height:0;cursor:pointer}.canvas-settings-cog svg,.canvas-move-handle svg{display:block;width:16px;height:16px;fill:currentColor;flex:none}.canvas-settings-cog:hover,.canvas-settings-cog:focus-visible{background:#086f91;outline:2px solid #fff;outline-offset:1px}.canvas-move-handle{position:absolute;top:50%;right:calc(50% + 2px);transform:translateY(-50%);z-index:5;display:grid;place-items:center;box-sizing:border-box;width:24px;height:24px;margin:0;padding:0;border:1px solid #fff;border-radius:5px;background:#17212dd9;color:#fff;line-height:0;font:inherit;appearance:none;cursor:grab;user-select:none;touch-action:none}.canvas-move-handle[aria-pressed="true"]{background:#087f9d;outline:2px solid #fff;outline-offset:1px}.canvas-move-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}.canvas-move-handle:active{cursor:grabbing}.canvas-resize-handle{position:absolute;right:4px;bottom:4px;z-index:5;width:24px;height:24px;cursor:nwse-resize;border-right:3px solid #fff;border-bottom:3px solid #fff;filter:drop-shadow(0 1px 2px #000);box-sizing:border-box;touch-action:none}.canvas-resize-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}</style><section class="shell" aria-label="Menu canvas"><div class="canvas"></div></section>`;
    const canvas = root.querySelector<HTMLElement>(".canvas")!;
    const trackWidths = () => {
      const actual = getComputedStyle(canvas).gridTemplateColumns.split(/\s+/).map((value) => parseFloat(value)).filter(Number.isFinite).slice(0, columns);
      if (actual.length === columns) return actual;
      const bounds = canvas.getBoundingClientRect();
      const style = getComputedStyle(canvas);
      const gap = parseFloat(style.columnGap) || 0;
      const inner = bounds.width - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - gap * (columns - 1);
      return Array.from({ length: columns }, () => inner / columns);
    };
    const columnOffset = (column: number) => {
      const widths = trackWidths();
      const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
      return widths.slice(0, Math.max(0, column - 1)).reduce((sum, width) => sum + width, 0) + Math.max(0, column - 1) * gap;
    };
    const spanPixelWidth = (column: number, span: number) => {
      const widths = trackWidths();
      const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
      return widths.slice(column - 1, column - 1 + span).reduce((sum, width) => sum + width, 0) + Math.max(0, span - 1) * gap;
    };
    const columnForPoint = (x: number) => {
      const widths = trackWidths();
      const gap = parseFloat(getComputedStyle(canvas).columnGap) || 0;
      let edge = 0;
      for (let index = 0; index < widths.length; index += 1) {
        const midpoint = edge + widths[index] / 2;
        if (x <= midpoint || index === widths.length - 1) return index + 1;
        edge += widths[index] + gap;
      }
      return widths.length;
    };
    const placementStyle = document.createElement("style");
    placementStyle.textContent = `.canvas{position:relative}.item[data-canvas-selected-move="true"],.item[data-canvas-selected-resize="true"]{outline:3px solid #03a9f4;outline-offset:-3px;box-shadow:inset 0 0 0 2px #03a9f4,0 0 18px 3px rgba(3,169,244,.58);z-index:6}.canvas-drop-preview,.canvas-resize-preview{position:absolute;z-index:7;box-sizing:border-box;pointer-events:none;border:3px solid #03a9f4;border-radius:10px;background:rgba(3,169,244,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 0 8px 2px rgba(3,169,244,.75),0 0 22px 5px rgba(3,169,244,.45)}.canvas-drop-preview.is-blocked{border-color:#ff6b6b;background:rgba(255,80,80,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 0 12px 3px rgba(255,80,80,.65)}.canvas-drop-preview[hidden]{display:none!important}@media(prefers-reduced-motion:no-preference){.canvas-drop-preview,.canvas-resize-preview{transition:left 70ms linear,top 70ms linear,width 70ms linear,height 70ms linear}}`;
    if (this.config.header_grid) {
      placementStyle.textContent += `.item[data-canvas-kind^="menu-"] .header-canvas-tile{justify-content:flex-start;padding:8px 10px;border-radius:10px}.item[data-canvas-kind="menu-stat"] .header-canvas-tile{padding-left:14px;gap:8px}.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle,.item[data-canvas-kind^="menu-"] .canvas-resize-handle{opacity:0;pointer-events:none;transition:opacity 120ms ease}.item[data-canvas-kind^="menu-"]:hover .canvas-settings-cog,.item[data-canvas-kind^="menu-"]:hover .canvas-move-handle,.item[data-canvas-kind^="menu-"]:hover .canvas-resize-handle,.item[data-canvas-kind^="menu-"]:focus-within .canvas-settings-cog,.item[data-canvas-kind^="menu-"]:focus-within .canvas-move-handle,.item[data-canvas-kind^="menu-"]:focus-within .canvas-resize-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-move-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-resize-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-move-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-resize-handle{opacity:1;pointer-events:auto}@media(hover:none){.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle,.item[data-canvas-kind^="menu-"] .canvas-resize-handle{opacity:1;pointer-events:auto}}`;
    } else {
      placementStyle.textContent += `.item[data-canvas-kind^="menu-"] .header-canvas-tile{padding:2px 8px 26px}.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle{top:calc(50% + 9px)}`;
    }
    if (this.config.header_grid) {
      placementStyle.textContent += `@container (max-width:64px){.item[data-canvas-kind^="menu-"] > .header-canvas-tile,.item[data-canvas-kind^="menu-"] > .header-canvas-tile.has-icon{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:2px;padding:1px}.item[data-canvas-kind^="menu-"] > .header-canvas-tile>svg,.item[data-canvas-kind^="menu-"] > .header-canvas-tile>ha-icon{width:12px!important;height:12px!important}.item[data-canvas-kind^="menu-"] > .header-canvas-tile>span{display:-webkit-box;align-self:center;box-sizing:border-box;flex:1 1 0%;min-width:0;max-width:100%;white-space:normal;overflow:hidden;text-overflow:clip;overflow-wrap:anywhere;word-break:normal;text-align:center;font-size:8px;line-height:1.05;-webkit-box-orient:vertical;-webkit-line-clamp:3}}`;
    }
    if (this.config.builder_controls) {
      placementStyle.textContent += `.canvas .item .canvas-move-handle{left:calc(50% - 26px)!important;right:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}.canvas .item .canvas-settings-cog{left:calc(50% + 2px)!important;right:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}.canvas .item[data-canvas-selected-move="true"],.canvas .item[data-canvas-selected-resize="true"]{outline:3px solid #03a9f4!important;box-shadow:inset 0 0 0 2px #03a9f4,0 0 18px 3px rgba(3,169,244,.75)!important}.canvas{background-image:repeating-linear-gradient(to right,rgba(3,169,244,.28) 0,rgba(3,169,244,.28) 1px,transparent 1px,transparent calc(100% / ${columns})),repeating-linear-gradient(to bottom,rgba(3,169,244,.28) 0,rgba(3,169,244,.28) 1px,transparent 1px,transparent ${rowHeight}px);background-origin:content-box;background-clip:content-box}`;
    }
    if (this.config.builder_controls && !this.config.header_grid) {
      placementStyle.textContent += `
        @media (max-width:601px) {
          .canvas .item > :is(.canvas-move-handle, .canvas-settings-cog, .canvas-resize-handle) {
            display:none;
          }
        }
      `;
    }
    if (this.config.header_grid && this.config.builder_controls) {
      placementStyle.textContent += `
        .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile {
          display:flex;align-items:center;justify-content:flex-start;gap:6px;padding:8px 10px;
          font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif);font-size:clamp(12px,2vw,18px);line-height:1.2;
          background:var(--ha-card-background,#20252b);
        }
        .canvas .item[data-canvas-kind="menu-stat"] > .header-canvas-tile {padding-left:14px;gap:8px}
        .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile > span {display:block;white-space:nowrap;line-height:inherit}
        .canvas .item[data-canvas-kind="menu-heading"] > .header-canvas-tile.active {background:var(--primary-color,#03a9f4)}
        .canvas .item[data-canvas-kind="menu-toggle"] > .header-canvas-tile.active {background:var(--toggle-active,var(--success-color,#4caf50))}
        @container (max-width:64px) {
          .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile {justify-content:center;gap:2px;padding:1px}
          .canvas .item[data-canvas-kind^="menu-"] > .header-canvas-tile > span {display:-webkit-box;white-space:normal;overflow-wrap:anywhere;font-size:8px;line-height:1.05;-webkit-line-clamp:3}
        }
        .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {opacity:0!important;pointer-events:none!important}
        .canvas .item[data-canvas-kind^="menu-"]:is(:hover,:focus-within,[data-canvas-selected-move="true"]) > :is(.canvas-move-handle,.canvas-settings-cog) {opacity:1!important;pointer-events:auto!important}
        @media(hover:none) {
          .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {opacity:1!important;pointer-events:auto!important}
        }
        .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {
          top:auto;bottom:2px;transform:none;width:18px;height:18px;
        }
        .canvas .item[data-canvas-kind^="menu-"] > .canvas-move-handle {left:calc(50% - 20px)!important}
        .canvas .item[data-canvas-kind^="menu-"] > .canvas-settings-cog {left:calc(50% + 2px)!important}
        .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) svg {width:13px;height:13px}
        @container (max-width:44px) {
          .canvas .item[data-canvas-kind^="menu-"] > :is(.canvas-move-handle,.canvas-settings-cog) {width:calc(50% - 2px)}
          .canvas .item[data-canvas-kind^="menu-"] > .canvas-move-handle {left:0!important}
          .canvas .item[data-canvas-kind^="menu-"] > .canvas-settings-cog {left:calc(50% + 1px)!important}
        }
      `;
    }
    if (!this.config.builder_controls && !this.config.header_grid) {
      // Playback in Fit mode uses only the rows reached by tiles. The editor
      // retains its configured rows so empty positions remain drop targets.
      placementStyle.textContent += `:host([data-fit-preview]) .canvas { grid-template-rows: none !important; }`;
    }
    root.appendChild(placementStyle);
    if (rows) canvas.style.gridTemplateRows = `repeat(${rows},minmax(${scrolling ? `${rowHeight}px` : "0"},1fr))`;
    if (this.config.header_grid) {
      const shell = root.querySelector<HTMLElement>(".shell")!;
      const height = rows * rowHeight + Math.max(0, rows - 1) * gridGap;
      this.style.height = `${height}px`;
      shell.style.height = `${height}px`;
      shell.style.overflowY = scrolling ? "auto" : "hidden";
      if (scrolling) {
        const scrollbar = document.createElement("style");
        scrollbar.textContent = menuBarScrollbar(".shell");
        root.append(scrollbar);
      }
      canvas.style.gridAutoRows = `${rowHeight}px`;
      canvas.style.gridTemplateRows = `repeat(${rows || 1},${rowHeight}px)`;
    }
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const wrapper = document.createElement("div");
      wrapper.className = "item";
      wrapper.dataset.canvasItem = String(item.id || "");
      wrapper.dataset.canvasKind = String(item.kind || "");
      const itemLabel = String(item.label || item.camera?.label || item.light?.label || item.sensor?.label || item.card?.name || item.card?.id || item.id);
      if (this.config.header_grid) wrapper.title = itemLabel;
      const layout = item.layout || {};
      const itemWidth = Math.max(1, Math.min(columns, Number(layout.width || item.width) || 1));
      const itemHeight = tileRowSpan(layout.height || item.height, this.config.max_item_height);
      wrapper.dataset.canvasWidth = String(itemWidth);
      wrapper.dataset.canvasHeight = String(itemHeight);
      const sizeCardToContent = naturalCardSizing && item.kind === "card" && itemHeight === 1;
      wrapper.style.gridColumn = `span ${itemWidth}`;
      wrapper.style.gridRow = `span ${itemHeight}`;
      if (sizeCardToContent) {
        wrapper.style.height = "auto";
        wrapper.style.alignSelf = "start";
        wrapper.style.overflow = "visible";
      }
      if (this.config.layout_mode === "manual" && Number(layout.column) > 0 && Number(layout.row) > 0) {
        wrapper.style.gridColumn = `${Math.max(1, Math.min(columns - itemWidth + 1, Number(layout.column)))} / span ${itemWidth}`;
        wrapper.style.gridRow = `${Math.max(1, Number(layout.row))} / span ${itemHeight}`;
      }
      let child: any;
      if (item.kind === "camera") child = document.createElement("echo-camera-tile");
      else if (item.kind === "light") child = document.createElement("echo-light-controls");
      else if (item.kind === "temperature") child = document.createElement("echo-temperature-readings");
      else if (item.kind === "card") child = document.createElement("echo-card-layout");
      else if (["menu-heading", "menu-stat", "menu-toggle"].includes(String(item.kind))) {
        child = document.createElement("div");
        child.className = `header-canvas-tile ${item.kind === "menu-stat" ? "kind-stat" : item.kind === "menu-heading" ? "kind-heading" : "kind-toggle"}${item.icon || (item.kind === "menu-stat" && item.status?.type === "time") ? " has-icon" : ""}${item.active ? " active" : ""}`;
        if (item.activeColor) child.style.setProperty("--toggle-active", String(item.activeColor));
        const itemStyle = item.layout || {};
        if (Number(itemStyle.font_size) > 0) child.style.fontSize = `${Math.max(12, Math.min(28, Number(itemStyle.font_size)))}px`;
        if (/^#[0-9a-f]{6}$/i.test(String(itemStyle.color || ""))) child.style.color = String(itemStyle.color);
        if (["left", "center", "right"].includes(String(itemStyle.alignment || ""))) child.style.justifyContent = String(itemStyle.alignment) === "center" ? "center" : String(itemStyle.alignment) === "right" ? "flex-end" : "flex-start";
        if (item.kind === "menu-stat" && item.status?.type === "time") {
          const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("width", "18"); icon.setAttribute("height", "18"); icon.setAttribute("aria-hidden", "true");
          icon.innerHTML = '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6.5v5.8l3.8 2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
          child.appendChild(icon);
        } else if (item.icon) {
          const iconName = String(item.icon);
          if (!customElements.get("ha-icon") && iconName === "mdi:view-dashboard") {
            const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("width", "24"); icon.setAttribute("height", "24"); icon.setAttribute("aria-hidden", "true");
            icon.innerHTML = '<path fill="currentColor" d="M3 3h8v8H3V3m10 0h8v5h-8V3m0 7h8v11h-8V10M3 13h8v8H3v-8z"/>';
            child.appendChild(icon);
          } else {
            const icon = document.createElement("ha-icon"); icon.setAttribute("icon", iconName); child.appendChild(icon);
          }
        }
        const label = document.createElement("span");
        if (item.kind === "menu-stat" && item.status) {
          const status = item.status;
          const isCallStatus = status.type === "call" || Object.prototype.hasOwnProperty.call(status, "call_device") || /^call(?:\s|$)/i.test(String(status.label || item.label || "").trim());
          const value = isCallStatus ? "" : status.type === "time" ? new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit", hour12: status.time_format !== "24" }).format(new Date()) : String(this._hass?.states?.[status.entity]?.state || "—");
          const unit = status.type === "entity" ? String(this._hass?.states?.[status.entity]?.attributes?.unit_of_measurement || "") : "";
          label.textContent = `${status.label ? `${status.label} ` : ""}${value}${unit ? ` ${unit}` : ""}`;
        } else label.textContent = String(item.label || "");
        if (item.kind === "menu-stat" && (item.status?.type === "call" || /^call(?:\s|$)/i.test(String(item.status?.label || item.label || "").trim()))) {
          label.textContent = label.textContent.replace(/\s*[—-]\s*$/, "");
        }
        child.appendChild(label);
      }
      if (!child) continue;
      child.dataset.canvasChild = "";
      if (item.kind === "camera") child.setConfig({ camera: item.camera, detection_types: this.config.detection_types || [] });
      if (item.kind === "light") child.setConfig({ lights: [item.light], columns: 1, layouts: { [item.light.entity]: { width: itemWidth, height: itemHeight } } });
      if (item.kind === "temperature") child.setConfig({ sensors: [item.sensor], columns: 1, layouts: { [item.sensor.entity]: { width: itemWidth, height: itemHeight } } });
      if (item.kind === "card") child.setConfig({ cards: [{ ...item.card, width: itemWidth, height: itemHeight }], columns: 1, natural_size: sizeCardToContent, fit_size: this.config.content_overflow === "fit" });
      if (sizeCardToContent) {
        child.style.height = "auto";
        child.style.minHeight = "auto";
        child.style.overflow = "visible";
      }
      if (this._hass) child.hass = this._hass;
      wrapper.appendChild(child);
      if (this.config.builder_controls) {
        wrapper.style.position = "relative";
        wrapper.draggable = false;
        const settings = document.createElement("button");
        settings.type = "button";
        settings.className = "canvas-settings-cog";
        settings.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm7.43 4.98c.04-.32.07-.65.07-.98s-.03-.66-.08-.98l2.12-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.6-.22l-2.5 1.01a8 8 0 0 0-1.69-.98l-.38-2.64a.5.5 0 0 0-.5-.42h-4a.5.5 0 0 0-.5.42l-.38 2.64a8 8 0 0 0-1.69.98l-2.5-1.01a.5.5 0 0 0-.6.22l-2 3.46a.5.5 0 0 0 .12.64l2.12 1.65a7.6 7.6 0 0 0 0 1.96l-2.12 1.65a.5.5 0 0 0-.12.64l2 3.46a.5.5 0 0 0 .6.22l2.5-1.01c.51.4 1.08.73 1.69.98l.38 2.64a.5.5 0 0 0 .5.42h4a.5.5 0 0 0 .5-.42l.38-2.64c.61-.25 1.18-.58 1.69-.98l2.5 1.01a.5.5 0 0 0 .6-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.65z"/></svg>';
        settings.setAttribute("aria-label", `Open ${itemLabel} settings`);
        settings.addEventListener("click", (event) => {
          event.stopPropagation();
          this.dispatchEvent(new CustomEvent("echo-builder-canvas-settings", { bubbles: true, composed: true, detail: { id: String(item.id || ""), kind: String(item.kind || "") } }));
        });
        wrapper.appendChild(settings);
        const move = document.createElement("button");
        move.type = "button";
        move.className = "canvas-move-handle";
        move.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M11 10V6H8l4-4 4 4h-3v4zm3 1h4V8l4 4-4 4v-3h-4zm-3 3v4h-3l4 4 4-4h-3v-4zm-1-3H6V8l-4 4 4 4v-3h4z"/></svg>';
        move.setAttribute("aria-label", `Move ${itemLabel}`);
        move.setAttribute("aria-description", "Drag this tile, or activate to choose a position. Keyboard users can activate and then use the arrow keys.");
        move.title = "Drag to move, or activate then choose a position";
        move.draggable = false;
        wrapper.appendChild(move);
        const handle = document.createElement("span");
        handle.className = "canvas-resize-handle";
        handle.setAttribute("role", "button");
        handle.setAttribute("aria-label", `Resize ${itemLabel}`);
        handle.setAttribute("aria-description", "Drag to resize, or use the arrow keys to resize by one grid cell.");
        handle.title = "Drag to resize; arrow keys resize by one grid cell";
        handle.tabIndex = 0;
        handle.draggable = false;
        const currentWidth = () => Math.max(1, Math.min(columns, Number(wrapper.dataset.canvasWidth) || itemWidth));
        const currentHeight = () => tileRowSpan(wrapper.dataset.canvasHeight || itemHeight, this.config.max_item_height);
        const columnAtTile = () => {
          const explicitColumn = Number(wrapper.style.gridColumn.match(/^(\d+)\s*\//)?.[1]);
          if (explicitColumn) return Math.max(1, Math.min(columns, explicitColumn));
          const bounds = canvas.getBoundingClientRect();
          const style = getComputedStyle(canvas);
          const gap = parseFloat(style.columnGap) || 8;
          const paddingLeft = parseFloat(style.paddingLeft) || 0;
          const paddingRight = parseFloat(style.paddingRight) || 0;
          return Math.max(1, Math.min(columns, columnForPoint(wrapper.getBoundingClientRect().left - bounds.left - paddingLeft)));
        };
        const maxResizeHeight = this.config.header_grid && !scrolling
          ? Math.max(1, rows - (Number(layout.row) || 1) + 1)
          : this.config.max_item_height;
        handle.addEventListener("keydown", (event) => {
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const maxWidth = columns - columnAtTile() + 1;
          const widthBefore = currentWidth();
          const heightBefore = currentHeight();
          const width = event.key === "ArrowLeft" ? Math.max(1, widthBefore - 1) : event.key === "ArrowRight" ? Math.min(maxWidth, widthBefore + 1) : widthBefore;
          const height = event.key === "ArrowUp" ? Math.max(1, heightBefore - 1)
            : event.key === "ArrowDown" && heightBefore < tileRowSpan(heightBefore + 1, maxResizeHeight) ? heightBefore + 1 : heightBefore;
          if (width !== widthBefore || height !== heightBefore) this.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", { bubbles: true, composed: true, detail: { id: String(item.id || ""), width, height } }));
        });
        handle.addEventListener("pointerdown", (event) => {
          if (event.button !== 0) return;
          event.preventDefault(); event.stopPropagation();
          const widthBefore = currentWidth();
          const heightBefore = currentHeight();
          const startX = event.clientX, startY = event.clientY;
          const tile = wrapper.getBoundingClientRect();
          const grid = canvas.getBoundingClientRect();
          const gap = parseFloat(getComputedStyle(canvas).columnGap) || 8;
          const rowGap = parseFloat(getComputedStyle(canvas).rowGap) || gap;
          const column = columnAtTile();
          const cellWidth = spanPixelWidth(column, 1);
          const rowHeight = Math.max(1, (tile.height - rowGap * (heightBefore - 1)) / heightBefore);
          const maxWidth = columns - columnAtTile() + 1;
          const resizePreview = document.createElement("div");
          resizePreview.className = "canvas-resize-preview";
          resizePreview.setAttribute("aria-hidden", "true");
          const gridBounds = canvas.getBoundingClientRect();
          const tileBounds = wrapper.getBoundingClientRect();
          resizePreview.style.left = `${tileBounds.left - gridBounds.left}px`;
          resizePreview.style.top = `${tileBounds.top - gridBounds.top}px`;
          canvas.appendChild(resizePreview);
          wrapper.setAttribute("data-canvas-selected-resize", "true");
          const dimensionsAt = (pointer: PointerEvent) => ({
            width: this.config.header_grid
              ? Array.from({ length: maxWidth }, (_, index) => index + 1).reduce((best, span) => Math.abs(spanPixelWidth(column, span) - (tile.width + pointer.clientX - startX)) < Math.abs(spanPixelWidth(column, best) - (tile.width + pointer.clientX - startX)) ? span : best, 1)
              : Math.max(1, Math.min(maxWidth, Math.round((tile.width + pointer.clientX - startX + gap) / (cellWidth + gap)))),
            height: tileRowSpan((tile.height + pointer.clientY - startY + rowGap) / Math.max(1, rowHeight + rowGap), maxResizeHeight),
          });
          const updateResizePreview = (pointer: PointerEvent) => {
            const next = dimensionsAt(pointer);
            resizePreview.style.width = `${this.config.header_grid ? spanPixelWidth(column, next.width) : Math.max(1, next.width * cellWidth + Math.max(0, next.width - 1) * gap)}px`;
            resizePreview.style.height = `${Math.max(1, next.height * rowHeight + Math.max(0, next.height - 1) * rowGap)}px`;
          };
          updateResizePreview(event);
          handle.setPointerCapture(event.pointerId);
          handle.addEventListener("pointermove", updateResizePreview);
          const finish = (end: PointerEvent) => {
            const { width, height } = dimensionsAt(end);
            handle.removeEventListener("pointermove", updateResizePreview);
            handle.releasePointerCapture(end.pointerId);
            if (width !== widthBefore || height !== heightBefore) this.dispatchEvent(new CustomEvent("echo-builder-canvas-resize", { bubbles: true, composed: true, detail: { id: String(item.id || ""), width, height } }));
            resizePreview.remove();
            wrapper.removeAttribute("data-canvas-selected-resize");
          };
          handle.addEventListener("pointerup", finish, { once: true });
          handle.addEventListener("pointercancel", () => {
            handle.removeEventListener("pointermove", updateResizePreview);
            resizePreview.remove();
            wrapper.removeAttribute("data-canvas-selected-resize");
          }, { once: true });
        });
        wrapper.appendChild(handle);
      }
      canvas.appendChild(wrapper);
    }
    if (this.config.builder_controls && !this.config.header_grid) {
      const drawGuide = () => {
        const computed = getComputedStyle(canvas);
        const paint = (direction: string, tracks: string, gap: string) => {
          let position = 0;
          const gutter = parseFloat(gap) || 0;
          const color = "rgba(3,169,244,.32)";
          const stops = [`${color} 0 1px`];
          for (const track of tracks.matchAll(/([\d.]+)px/g)) {
            const end = position + Number(track[1]);
            if (end > position + 1) stops.push(`transparent ${position + 1}px ${end - 1}px`, `${color} ${end - 1}px ${end}px`);
            position = end + gutter;
            if (gutter) stops.push(`transparent ${end}px ${position}px`, `${color} ${position}px ${position + 1}px`);
          }
          return `linear-gradient(to ${direction}, ${stops.join(", ")})`;
        };
        canvas.style.backgroundImage = [
          paint("right", computed.gridTemplateColumns, computed.columnGap),
          paint("bottom", computed.gridTemplateRows, computed.rowGap),
        ].join(", ");
      };
      this.gridGuideObserver = new ResizeObserver(drawGuide);
      this.gridGuideObserver.observe(canvas);
      canvas.querySelectorAll(".item").forEach((tile) => this.gridGuideObserver?.observe(tile));
    }
    if (this.config.header_grid) {
      const fitHeaderLabels = () => fitMenuBarLabels(canvas, ".kind-heading, .kind-stat");
      this.headerLabelObserver = new ResizeObserver(fitHeaderLabels);
      this.headerLabelObserver.observe(canvas);
      requestAnimationFrame(fitHeaderLabels);
    }
    if (this.config.builder_controls) {
      canvas.style.position = "relative";
      const placementPreview = document.createElement("div");
      placementPreview.className = "canvas-drop-preview";
      placementPreview.setAttribute("aria-hidden", "true");
      placementPreview.hidden = true;
      canvas.appendChild(placementPreview);
      const rowGeometry = (style: CSSStyleDeclaration) => {
        const tracks = Array.from(style.gridTemplateRows.matchAll(/([\d.]+)px/g), (match) => Number(match[1]));
        const gap = parseFloat(style.rowGap) || 0;
        const fallback = tracks[tracks.length - 1] || rowHeight;
        const starts = [0];
        for (const track of tracks) starts.push(starts[starts.length - 1] + track + gap);
        const offset = (row: number) => starts[row - 1] ?? starts[tracks.length] + (row - 1 - tracks.length) * (fallback + gap);
        return {
          count: tracks.length,
          offset,
          height: (row: number, span: number) => offset(row + span) - offset(row) - gap,
          rowAt: (top: number) => Math.max(0, starts.findIndex((start) => start >= top - 0.5)) + 1,
        };
      };
      const placementAt = (source: string, clientX: number, clientY: number) => {
        const tiles = Array.from(canvas.querySelectorAll<HTMLElement>(".item"));
        const dragged = tiles.find((tile) => tile.dataset.canvasItem === source);
        if (!dragged || !source) return undefined;
        const grid = canvas.getBoundingClientRect();
        const gridStyle = getComputedStyle(canvas);
        const gap = parseFloat(gridStyle.columnGap) || 0;
        const geometry = rowGeometry(gridStyle);
        if (!geometry.count) return undefined;
        const paddingLeft = parseFloat(gridStyle.paddingLeft) || 0;
        const paddingTop = parseFloat(gridStyle.paddingTop) || 0;
        const cellWidth = spanPixelWidth(1, 1);
        const startX = grid.left + paddingLeft, startY = grid.top + paddingTop;
        const positions: Record<string, { row: number; column: number; width: number; height: number }> = {};
        for (const tile of tiles) {
          const id = tile.dataset.canvasItem || "";
          const rect = tile.getBoundingClientRect();
          positions[id] = {
            row: geometry.rowAt(rect.top - startY),
            column: Math.max(1, Math.min(columns, columnForPoint(rect.left - startX))),
            width: Math.max(1, Number(tile.style.gridColumn.match(/span (\d+)/)?.[1]) || 1),
            height: Math.max(1, Number(tile.style.gridRow.match(/span (\d+)/)?.[1]) || 1),
          };
        }
        const moving = positions[source];
        if (!moving) return undefined;
        const spanWidth = this.config.header_grid ? spanPixelWidth(moving.column, moving.width) : moving.width * cellWidth + (moving.width - 1) * gap;
        const sameRowHeading = this.config.header_grid && dragged.dataset.canvasKind === "menu-heading"
          ? tiles.find((tile) => {
            const target = positions[tile.dataset.canvasItem || ""];
            const rect = tile.getBoundingClientRect();
            return tile !== dragged && tile.dataset.canvasKind === "menu-heading" && target?.row === moving.row
              && clientX >= rect.left && clientX < rect.right && clientY >= rect.top && clientY < rect.bottom;
          })
          : undefined;
        const swapId = sameRowHeading?.dataset.canvasItem;
        const column = swapId ? positions[swapId].column : this.config.header_grid
          ? Math.max(1, Math.min(columns - moving.width + 1, Array.from({ length: Math.max(1, columns - moving.width + 1) }, (_, index) => index + 1).reduce((best, candidate) => Math.abs(columnOffset(candidate) + spanPixelWidth(candidate, moving.width) / 2 - (clientX - startX)) < Math.abs(columnOffset(best) + spanPixelWidth(best, moving.width) / 2 - (clientX - startX)) ? candidate : best, 1)))
          : Math.max(1, Math.min(columns, Math.round((clientX - startX - spanWidth / 2) / (cellWidth + gap)) + 1));
        const lastRow = scrolling ? geometry.count : geometry.count - moving.height + 1;
        const distanceToRow = (row: number) => Math.abs(geometry.offset(row) + geometry.height(row, moving.height) / 2 - (clientY - startY));
        let row = 1;
        for (let candidate = 2; candidate <= lastRow; candidate++) {
          if (distanceToRow(candidate) < distanceToRow(row)) row = candidate;
        }
        if (swapId) row = moving.row;
        const destination = { ...moving, row, column };
        const swapDestination = swapId ? { ...positions[swapId], column: moving.column } : undefined;
        const fitsInGrid = (place: typeof moving) => place.column + place.width - 1 <= columns
          && (!this.config.header_grid || this.config.content_overflow === "scroll" || place.row + place.height - 1 <= rows);
        const overlaps = (a: typeof moving, b: typeof moving) => a.column < b.column + b.width && a.column + a.width > b.column
          && a.row < b.row + b.height && a.row + a.height > b.row;
        const fits = fitsInGrid(destination) && (!swapDestination || fitsInGrid(swapDestination));
        const occupied = Boolean(swapDestination && overlaps(destination, swapDestination)) || Object.entries(positions).some(
          ([id, place]) => id !== source && id !== swapId && (overlaps(destination, place) || Boolean(swapDestination && overlaps(swapDestination, place))),
        );
        const preview = {
          left: paddingLeft + (this.config.header_grid ? columnOffset(column) : (column - 1) * (cellWidth + gap)),
          top: paddingTop + geometry.offset(row),
          width: this.config.header_grid ? spanPixelWidth(column, moving.width) : spanWidth,
          height: geometry.height(row, moving.height),
        };
        return { positions, destination, swapId, swapDestination, fits, occupied, preview };
      };
      const showPlacementPreview = (source: string, clientX: number, clientY: number) => {
        const placement = placementAt(source, clientX, clientY);
        if (!placement) { placementPreview.hidden = true; return false; }
        placementPreview.hidden = false;
        placementPreview.style.left = `${placement.preview.left}px`;
        placementPreview.style.top = `${placement.preview.top}px`;
        placementPreview.style.width = `${placement.preview.width}px`;
        placementPreview.style.height = `${placement.preview.height}px`;
        placementPreview.classList.toggle("is-valid", placement.fits && !placement.occupied);
        placementPreview.classList.toggle("is-blocked", !placement.fits || placement.occupied);
        return placement.fits && !placement.occupied;
      };
      const placeTileAt = (source: string, clientX: number, clientY: number) => {
        const placement = placementAt(source, clientX, clientY);
        if (!placement || !placement.fits || placement.occupied) {
          showPlacementPreview(source, clientX, clientY);
          return false;
        }
        const { positions, destination, swapId, swapDestination } = placement;
        positions[source] = destination;
        if (swapId && swapDestination) positions[swapId] = swapDestination;
        placementPreview.hidden = true;
        this.dispatchEvent(new CustomEvent("echo-builder-canvas-place", { bubbles: true, composed: true, detail: { source, positions } }));
        return true;
      };
      let armedSource = "";
      let skipClickSource = "";
      const moveHandles = Array.from(canvas.querySelectorAll<HTMLButtonElement>(".canvas-move-handle"));
      const updateArmedState = () => moveHandles.forEach((handle) => {
        const source = handle.closest<HTMLElement>(".item")?.dataset.canvasItem || "";
        const armed = Boolean(armedSource && source === armedSource);
        handle.setAttribute("aria-pressed", String(armed));
        const tile = handle.closest<HTMLElement>(".item");
        if (armed) tile?.setAttribute("data-canvas-selected-move", "true");
        else tile?.removeAttribute("data-canvas-selected-move");
        handle.title = armed ? "Choose an empty position; use arrow keys to move, Escape to cancel" : "Drag to move, or activate then choose a position";
        handle.setAttribute("aria-description", armed ? "Choose an empty spot, or use the arrow keys to move one grid cell. Press Escape to cancel." : "Drag this tile, or activate to choose a position. Keyboard users can activate and then use the arrow keys.");
      });
      const pointerDrag: { source: string; pointerId?: number; start?: { x: number; y: number }; point?: { x: number; y: number }; moved: boolean } = { source: "", moved: false };
      moveHandles.forEach((handle) => {
        handle.tabIndex = 0;
        handle.addEventListener("pointerdown", (event) => {
          if (event.button !== 0) return;
          const tile = handle.closest<HTMLElement>(".item");
          if (!tile) return;
          pointerDrag.source = tile.dataset.canvasItem || "";
          pointerDrag.pointerId = event.pointerId;
          pointerDrag.start = { x: event.clientX, y: event.clientY };
          pointerDrag.point = pointerDrag.start;
          pointerDrag.moved = false;
          handle.setPointerCapture(event.pointerId);
          event.preventDefault();
        });
        handle.addEventListener("pointermove", (event) => {
          if (!pointerDrag.source || pointerDrag.pointerId !== event.pointerId || !pointerDrag.start) return;
          pointerDrag.point = { x: event.clientX, y: event.clientY };
          pointerDrag.moved ||= Math.hypot(event.clientX - pointerDrag.start.x, event.clientY - pointerDrag.start.y) > 8;
          if (pointerDrag.moved) {
            const tile = canvas.querySelector<HTMLElement>(`.item[data-canvas-item="${CSS.escape(pointerDrag.source)}"]`);
            if (tile) tile.setAttribute("data-canvas-selected-move", "true");
            showPlacementPreview(pointerDrag.source, event.clientX, event.clientY);
            if (tile) tile.style.opacity = ".45";
          }
        });
        const clearPointerDrag = () => {
          const tile = canvas.querySelector<HTMLElement>(`.item[data-canvas-item="${CSS.escape(pointerDrag.source)}"]`);
          if (tile) { tile.style.opacity = ""; tile.removeAttribute("data-canvas-selected-move"); }
          pointerDrag.source = "";
          pointerDrag.pointerId = undefined;
          pointerDrag.start = undefined;
          pointerDrag.point = undefined;
          pointerDrag.moved = false;
        };
        handle.addEventListener("pointerup", (event) => {
          if (!pointerDrag.source || pointerDrag.pointerId !== event.pointerId) return;
          const source = pointerDrag.source;
          const point = pointerDrag.point || { x: event.clientX, y: event.clientY };
          const moved = pointerDrag.moved;
          if (moved) {
            skipClickSource = source;
            window.setTimeout(() => { if (skipClickSource === source) skipClickSource = ""; }, 0);
            if (placeTileAt(source, point.x, point.y)) {
              armedSource = "";
              updateArmedState();
            }
          }
          clearPointerDrag();
        });
        handle.addEventListener("pointercancel", () => { placementPreview.hidden = true; clearPointerDrag(); });
        handle.addEventListener("click", (event) => {
          event.stopPropagation();
          const source = handle.closest<HTMLElement>(".item")?.dataset.canvasItem || "";
          if (skipClickSource === source) { skipClickSource = ""; return; }
          armedSource = armedSource === source ? "" : source;
          placementPreview.hidden = true;
          updateArmedState();
        });
        handle.addEventListener("keydown", (event) => {
          const source = handle.closest<HTMLElement>(".item")?.dataset.canvasItem || "";
          if (!source) return;
          if (event.key === "Escape" && armedSource) {
            event.preventDefault();
            armedSource = "";
            placementPreview.hidden = true;
            updateArmedState();
            return;
          }
          if (!armedSource || source !== armedSource || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          const tile = handle.closest<HTMLElement>(".item");
          const grid = canvas.getBoundingClientRect();
          const gridStyle = getComputedStyle(canvas);
          const paddingLeft = parseFloat(gridStyle.paddingLeft) || 0;
          const startY = grid.top + (parseFloat(gridStyle.paddingTop) || 0);
          const geometry = rowGeometry(gridStyle);
          if (!tile || !geometry.count) return;
          event.preventDefault();
          const rect = tile.getBoundingClientRect();
          const deltaX = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
          const deltaY = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
          const currentColumn = Math.max(1, Math.min(columns, columnForPoint(tile.getBoundingClientRect().left - grid.left - paddingLeft)));
          const targetColumn = Math.max(1, Math.min(columns, currentColumn + deltaX));
          const targetX = deltaX ? grid.left + paddingLeft + columnOffset(targetColumn) + spanPixelWidth(targetColumn, Number(tile?.dataset.canvasWidth) || 1) / 2 : rect.left + rect.width / 2;
          const targetRow = Math.max(1, geometry.rowAt(rect.top - startY) + deltaY);
          const targetY = startY + geometry.offset(targetRow) + geometry.height(targetRow, Number(tile.dataset.canvasHeight) || 1) / 2;
          showPlacementPreview(source, targetX, targetY);
          if (placeTileAt(source, targetX, targetY)) {
            armedSource = "";
            placementPreview.hidden = true;
            updateArmedState();
          }
        });
      });
      canvas.addEventListener("click", (event) => {
        if (!armedSource) return;
        const target = event.target as Element | null;
        if (target?.closest(".item") && !this.config.header_grid) return;
        if (placeTileAt(armedSource, event.clientX, event.clientY)) {
          armedSource = "";
          placementPreview.hidden = true;
          updateArmedState();
        }
      });
      canvas.addEventListener("pointermove", (event) => {
        if (!armedSource) return;
        const target = event.target as Element | null;
        if (target?.closest(".item")) { placementPreview.hidden = true; return; }
        showPlacementPreview(armedSource, event.clientX, event.clientY);
      });
    }
  }
}

class EchoMenuMessage extends HTMLElement {
  private config: any = {};
  setConfig(config: any) { this.config = config || {}; this.render(); setMenuVisibility(this, this.config); }
  connectedCallback() { this.render(); setMenuVisibility(this, this.config); }
  private render() { this.textContent = String(this.config.message || ""); }
}

/** Keeps the menu bar outside the responsive, optionally-scrollable content area. */
class EchoMenuContent extends HTMLElement {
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
if (!customElements.get('echo-card-layout')) customElements.define('echo-card-layout', EchoCardLayout);
if (!customElements.get('echo-menu-canvas')) customElements.define('echo-menu-canvas', EchoMenuCanvas);
if (!customElements.get('echo-menu-message')) customElements.define('echo-menu-message', EchoMenuMessage);
if (!customElements.get('echo-menu-content')) customElements.define('echo-menu-content', EchoMenuContent);
