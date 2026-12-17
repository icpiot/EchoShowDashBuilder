import { menuBarGrid } from "../menu-bar-grid";
import { echoCallAvailability, echoCallDevices, matchesEchoCallNode } from "../echo-call";
import type { Hass } from "./ha";
import { localPath, stateIcon } from "./menu-state";
import { styles, escapeAttribute } from "./tile-markup";
import { menuBarScrollbar, fitMenuBarLabels } from "./header-style";

export class EchoMenu extends HTMLElement {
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
