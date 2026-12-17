import { cardFingerprint, reconcileCardLibrary, type EchoCardLibraryEntry, type HolderCard } from "../card-library";
import type { EchoMenuConfig } from "../model/dashboard";
import type { Hass } from "./contracts";
import { selectedLovelaceCardIds } from "./menu-model";

type CallWS = NonNullable<Hass["callWS"]>;

export function newCardId(): string {
  return typeof crypto?.randomUUID === "function"
    ? `lovelace-${crypto.randomUUID()}`
    : `lovelace-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function createCardHolder(callWS: CallWS, config: any): Promise<string> {
  const current = String(config.card_holder_url_path || "");
  const dashboards = await callWS({ type: "lovelace/dashboards/list" });
  const existing = Array.isArray(dashboards) ? dashboards.find((item: any) => item.url_path === current || item.url_path === "echo-show-custom-card-holder") : undefined;
  if (existing?.url_path) return String(existing.url_path);
  const urlPath = "echo-show-custom-card-holder";
  const created = await callWS({ type: "lovelace/dashboards/create", url_path: urlPath, title: "Echo Show Custom Card Holder", show_in_sidebar: false, require_admin: false });
  await callWS({ type: "lovelace/config/save", url_path: String(created.url_path || urlPath), config: {
    title: "Echo Show Custom Card Holder",
    views: [{ title: "Cards", path: "cards", cards: [] }],
  } });
  return String(created.url_path || urlPath);
}

export async function syncCardLibrary(callWS: CallWS, holderPath: string, readLibrary: () => EchoCardLibraryEntry[]): Promise<EchoCardLibraryEntry[]> {
  const holder = await callWS({ type: "lovelace/config", url_path: holderPath });
  const cards: HolderCard[] = [];
  (Array.isArray(holder?.views) ? holder.views : []).forEach((view: any, viewIndex: number) => {
    (Array.isArray(view?.cards) ? view.cards : []).forEach((config: any, position: number) => {
      if (config && typeof config === "object") cards.push({ config, view_path: String(view.path || viewIndex), position });
    });
  });
  const library = readLibrary();
  return reconcileCardLibrary(Array.isArray(library) ? library : [], cards, holderPath, newCardId);
}

export async function resolveLovelaceCards(callWS: CallWS, config: any, menus: EchoMenuConfig[]): Promise<Record<string, Record<string, unknown>>> {
  const selectedIds = selectedLovelaceCardIds(menus);
  if (!selectedIds.size) return {};
  const holderPath = String(config.card_holder_url_path || "");
  if (!holderPath) throw new Error("Open the Custom Card Holder and sync its card library before applying this setup.");
  const holder = await callWS({ type: "lovelace/config", url_path: holderPath });
  const cards: Record<string, unknown>[] = [];
  (Array.isArray(holder?.views) ? holder.views : []).forEach((view: any) => (Array.isArray(view?.cards) ? view.cards : []).forEach((card: any) => {
    if (card && typeof card === "object") cards.push(card);
  }));
  const library: EchoCardLibraryEntry[] = Array.isArray(config.card_library) ? config.card_library : [];
  const resolved: Record<string, Record<string, unknown>> = {};
  for (const id of selectedIds) {
    const entry = library.find((item) => item.id === id);
    const card = entry && cards.find((item) => cardFingerprint(item) === entry.fingerprint);
    if (!entry || entry.missing || !card) throw new Error(`The selected Lovelace Card (${entry?.name || id}) is missing from the Custom Card Holder.`);
    resolved[id] = card;
  }
  return resolved;
}

interface HolderEditor {
  config: any;
  readonly shadowRoot: ShadowRoot | null;
  callWS: CallWS;
  getCurrentConfig(): any;
  persistBuilderConfig(config: any): Promise<void>;
  emit(patch: Record<string, unknown>, rerender: boolean): void;
  render(): void;
}

export function bindHolderActions(
  root: ShadowRoot,
  cardLibrary: EchoCardLibraryEntry[],
  menuProfiles: EchoMenuConfig[],
  editor: HolderEditor,
) {
  root.querySelectorAll<HTMLInputElement>("[data-card-library-name]").forEach((input) => input.addEventListener("change", async () => {
    const id = input.dataset.cardLibraryName || "";
    const name = input.value.trim();
    if (!id || !name) return;
    const nextLibrary = cardLibrary.map((card) => card.id === id ? { ...card, name } : card);
    const status = root.querySelector<HTMLElement>("#card-holder-status");
    try {
      await editor.persistBuilderConfig({ ...editor.getCurrentConfig(), card_library: nextLibrary });
      editor.config = { ...editor.config, card_library: nextLibrary };
      if (status) status.textContent = `Saved the display name for ${name}.`;
    } catch (error) { if (status) status.textContent = `Could not save that card name: ${String(error)}`; }
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-remove-missing-card]").forEach((button) => button.addEventListener("click", () => {
    const cardId = button.dataset.removeMissingCard || "";
    const card = cardLibrary.find((entry) => entry.id === cardId);
    if (!cardId || !card) return;
    const menusUsing = menuProfiles.filter((menu) => (menu.lovelace_card_ids || []).includes(cardId)).map((menu) => menu.label);
    const menuText = menusUsing.length ? ` from ${menusUsing.join(", ")}` : "";
    if (!window.confirm(`Remove the missing card “${card.name || "Unnamed card"}”${menuText}? This deletes its menu references.`)) return;
    const menus = editor.getCurrentConfig().menus.map((menu: any) => {
      const ids = Array.isArray(menu.lovelace_card_ids) ? menu.lovelace_card_ids.filter((id: string) => id !== cardId) : [];
      const layouts = { ...(menu.lovelace_card_layouts || {}) };
      delete layouts[cardId];
      const canvasLayouts = { ...(menu.canvas_layouts || {}) };
      delete canvasLayouts[`card:${cardId}`];
      return { ...menu, lovelace_card_ids: ids, lovelace_card_layouts: layouts, canvas_order: (menu.canvas_order || []).filter((id: string) => id !== `card:${cardId}`), canvas_layouts: canvasLayouts };
    });
    editor.emit({ menus, card_library: cardLibrary.filter((entry) => entry.id !== cardId) }, true);
  }));
  root.querySelector<HTMLButtonElement>("#open-card-holder")?.addEventListener("click", async () => {
    const status = root.querySelector<HTMLElement>("#card-holder-status");
    try {
      if (status) status.textContent = "Opening the native Lovelace card holder…";
      const holderPath = await createCardHolder(editor.callWS, editor.config);
      const next = { ...editor.getCurrentConfig(), card_holder_url_path: holderPath };
      await editor.persistBuilderConfig(next);
      window.location.assign(`/${holderPath}/cards`);
    } catch (error) { if (status) status.textContent = `Could not open the card holder: ${String(error)}`; }
  });
  root.querySelector<HTMLButtonElement>("#sync-card-holder")?.addEventListener("click", async () => {
    const status = root.querySelector<HTMLElement>("#card-holder-status");
    const holderPath = String(editor.config.card_holder_url_path || "");
    if (!holderPath) return;
    try {
      if (status) status.textContent = "Syncing cards saved in the native Lovelace holder…";
      const card_library = await syncCardLibrary(editor.callWS, holderPath, () => editor.config.card_library);
      const next = { ...editor.getCurrentConfig(), card_library };
      await editor.persistBuilderConfig(next);
      editor.config = next;
      editor.render();
      const nextStatus = editor.shadowRoot?.querySelector<HTMLElement>("#card-holder-status");
      if (nextStatus) nextStatus.textContent = `Synced ${card_library.filter((card) => !card.missing).length} cards.`;
    } catch (error) { if (status) status.textContent = `Could not sync the card library: ${String(error)}`; }
  });
}
