import { escapeHtml, MENU_ICON_CHOICES, iconChoiceMarkup, toggleIconChoiceMarkup } from "./fields";

export interface IconCache {
  mdiIconNames: string[];
  mdiIconLoad?: Promise<string[]>;
}

export async function loadMdiIconNames(cache: IconCache): Promise<string[]> {
  if (cache.mdiIconNames.length) return cache.mdiIconNames;
  if (!cache.mdiIconLoad) cache.mdiIconLoad = fetch("https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.css")
    .then((response) => response.ok ? response.text() : "")
    .then((css) => Array.from(css.matchAll(/\.mdi-([a-z0-9-]+)::?before/g), (match) => `mdi:${match[1]}`))
    .then((names) => [...new Set(names)].sort())
    .catch(() => []);
  cache.mdiIconNames = await cache.mdiIconLoad;
  return cache.mdiIconNames;
}

export function bindIconPickers(
  root: ShadowRoot, loadIcons: () => Promise<string[]>,
  updateMenus: () => void, updateToggles: () => void,
) {
  // The icon search is a floating panel.  It must never trap the editor:
  // Escape or clicking anywhere outside it closes it, even on narrow screens.
  root.addEventListener("keydown", (event) => {
    if ((event as KeyboardEvent).key === "Escape") root.querySelectorAll<HTMLDetailsElement>(".icon-picker[open]").forEach((picker) => picker.removeAttribute("open"));
  });
  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest(".icon-picker")) root.querySelectorAll<HTMLDetailsElement>(".icon-picker[open]").forEach((picker) => picker.removeAttribute("open"));
  });
  const showMenuIcon = (card: HTMLElement, icon: string) => {
    const preview = card.querySelector<HTMLElement>("[data-icon-preview]");
    if (preview) preview.innerHTML = icon ? `<ha-icon icon="${escapeHtml(icon)}"></ha-icon>` : "No icon";
  };
  // Keep the visual preview responsive without emitting changes while a user
  // types.  This avoids the editor jumping back to the top of the page.
  root.querySelectorAll<HTMLInputElement>("[data-menu-icon]").forEach((input) => input.addEventListener("input", () => {
    const card = input.closest<HTMLElement>("[data-menu-card]");
    if (card) showMenuIcon(card, input.value.trim());
  }));
  const bindIconChoice = (button: HTMLButtonElement) => button.addEventListener("click", () => {
    const card = button.closest<HTMLElement>("[data-menu-card]");
    const input = card?.querySelector<HTMLInputElement>("[data-menu-icon]");
    if (!card || !input) return;
    input.value = button.dataset.menuIconChoice || "";
    showMenuIcon(card, input.value);
    card.querySelector<HTMLDetailsElement>(".icon-picker")?.removeAttribute("open");
    updateMenus();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-menu-icon-choice]").forEach(bindIconChoice);
  root.querySelectorAll<HTMLInputElement>("[data-icon-search]").forEach((input) => input.addEventListener("input", async () => {
    const picker = input.closest<HTMLElement>(".icon-picker");
    const options = picker?.querySelector<HTMLElement>(".icon-options");
    const status = picker?.querySelector<HTMLElement>(".icon-search-status");
    const query = input.value.trim().toLowerCase();
    if (!options || !status) return;
    if (!query) {
      options.innerHTML = MENU_ICON_CHOICES.map(([value, label]) => iconChoiceMarkup(value, label)).join("");
      status.textContent = "";
      options.querySelectorAll<HTMLButtonElement>("[data-menu-icon-choice]").forEach(bindIconChoice);
      return;
    }
    status.textContent = "Searching the Material Design icon library…";
    const names = await loadIcons();
    // Ignore an older request after the user has continued typing.
    if (input.value.trim().toLowerCase() !== query) return;
    const matches = names.filter((name) => name.includes(query)).slice(0, 48);
    options.innerHTML = matches.map((name) => iconChoiceMarkup(name, name.slice(4))).join("");
    status.textContent = matches.length ? `${matches.length} matching icons shown.` : names.length ? "No matching icons found." : "The full icon library could not be loaded; common choices remain available.";
    options.querySelectorAll<HTMLButtonElement>("[data-menu-icon-choice]").forEach(bindIconChoice);
  }));
  const showToggleIcon = (card: HTMLElement, icon: string) => {
    const preview = card.querySelector<HTMLElement>("[data-toggle-icon-preview]");
    if (preview) preview.innerHTML = icon ? `<ha-icon icon="${escapeHtml(icon)}"></ha-icon>` : "No icon";
  };
  root.querySelectorAll<HTMLInputElement>("[data-toggle-icon]").forEach((input) => input.addEventListener("input", () => {
    const card = input.closest<HTMLElement>("[data-toggle-card]");
    if (card) showToggleIcon(card, input.value.trim());
  }));
  const bindToggleIconChoice = (button: HTMLButtonElement) => button.addEventListener("click", () => {
    const card = button.closest<HTMLElement>("[data-toggle-card]");
    const input = card?.querySelector<HTMLInputElement>("[data-toggle-icon]");
    if (!card || !input) return;
    input.value = button.dataset.toggleIconChoice || "";
    showToggleIcon(card, input.value);
    card.querySelector<HTMLDetailsElement>(".icon-picker")?.removeAttribute("open");
    updateToggles();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-toggle-icon-choice]").forEach(bindToggleIconChoice);
  root.querySelectorAll<HTMLInputElement>("[data-toggle-icon-search]").forEach((input) => input.addEventListener("input", async () => {
    const picker = input.closest<HTMLElement>(".icon-picker");
    const options = picker?.querySelector<HTMLElement>(".icon-options");
    const status = picker?.querySelector<HTMLElement>(".icon-search-status");
    const query = input.value.trim().toLowerCase();
    if (!options || !status) return;
    if (!query) {
      options.innerHTML = MENU_ICON_CHOICES.map(([value, label]) => toggleIconChoiceMarkup(value, label)).join("");
      status.textContent = "";
      options.querySelectorAll<HTMLButtonElement>("[data-toggle-icon-choice]").forEach(bindToggleIconChoice);
      return;
    }
    status.textContent = "Searching the Material Design icon library…";
    const names = await loadIcons();
    if (input.value.trim().toLowerCase() !== query) return;
    const matches = names.filter((name) => name.includes(query)).slice(0, 48);
    options.innerHTML = matches.map((name) => toggleIconChoiceMarkup(name, name.slice(4))).join("");
    status.textContent = matches.length ? `${matches.length} matching icons shown.` : names.length ? "No matching icons found." : "The full icon library could not be loaded; common choices remain available.";
    options.querySelectorAll<HTMLButtonElement>("[data-toggle-icon-choice]").forEach(bindToggleIconChoice);
  }));
}
