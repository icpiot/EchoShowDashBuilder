import type { EchoSavedDashboardProfile } from "../model/dashboard";

export const dialogMarkup = `<div id="builder-dialog" class="builder-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="builder-dialog-title"><div class="builder-dialog-card"><h3 id="builder-dialog-title"></h3><p id="builder-dialog-message"></p><label id="builder-dialog-input-label" for="builder-dialog-input">Name</label><input id="builder-dialog-input" type="text" autocomplete="off"><div id="builder-dialog-error" class="builder-dialog-error" aria-live="polite"></div><div class="builder-dialog-actions"><button id="builder-dialog-cancel" type="button">Cancel</button><button id="builder-dialog-confirm" type="button">Continue</button></div></div></div>`;

export function bindDialog(root: ShadowRoot, savedProfiles: EchoSavedDashboardProfile[]) {
  const builderDialog = root.querySelector<HTMLElement>("#builder-dialog");
  const dialogTitle = root.querySelector<HTMLElement>("#builder-dialog-title");
  const dialogMessage = root.querySelector<HTMLElement>("#builder-dialog-message");
  const dialogInput = root.querySelector<HTMLInputElement>("#builder-dialog-input");
  const dialogInputLabel = root.querySelector<HTMLElement>("#builder-dialog-input-label");
  const dialogError = root.querySelector<HTMLElement>("#builder-dialog-error");
  const dialogConfirm = root.querySelector<HTMLButtonElement>("#builder-dialog-confirm");
  const dialogCancel = root.querySelector<HTMLButtonElement>("#builder-dialog-cancel");
  let resolveDialog: ((value: string | boolean | undefined) => void) | undefined;
  let dialogTrigger: HTMLElement | null = null;
  const closeBuilderDialog = (value: string | boolean | undefined) => {
    if (!builderDialog) return;
    builderDialog.hidden = true;
    const resolve = resolveDialog;
    resolveDialog = undefined;
    resolve?.(value);
    dialogTrigger?.focus();
    dialogTrigger = null;
  };
  const openBuilderDialog = (options: { title: string; message: string; kind: "name" | "confirm"; initial?: string; confirmLabel?: string }) => new Promise<string | boolean | undefined>((resolve) => {
    if (!builderDialog || !dialogTitle || !dialogMessage || !dialogConfirm || !dialogInput || !dialogInputLabel) { resolve(undefined); return; }
    resolveDialog = resolve;
    const shadowActive = root.activeElement;
    dialogTrigger = shadowActive instanceof HTMLElement ? shadowActive : (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    dialogTitle.textContent = options.title;
    dialogMessage.textContent = options.message;
    dialogConfirm.textContent = options.confirmLabel || (options.kind === "name" ? "Continue" : "Confirm");
    dialogInputLabel.hidden = options.kind !== "name";
    dialogInput.hidden = options.kind !== "name";
    dialogInput.value = options.initial || "";
    if (dialogError) dialogError.textContent = "";
    builderDialog.hidden = false;
    (options.kind === "name" ? dialogInput : dialogConfirm).focus();
  });
  dialogCancel?.addEventListener("click", () => closeBuilderDialog(undefined));
  dialogConfirm?.addEventListener("click", () => {
    if (dialogInput && !dialogInput.hidden) {
      const value = dialogInput.value.trim();
      if (!value) { if (dialogError) dialogError.textContent = "Enter a name to continue."; dialogInput.focus(); return; }
      if (savedProfiles.some((profile) => profile.name.localeCompare(value, undefined, { sensitivity: "accent" }) === 0)) {
        if (dialogError) dialogError.textContent = `A Dash named “${value}” already exists. Names must be unique.`;
        dialogInput.focus();
        return;
      }
      closeBuilderDialog(value);
      return;
    }
    closeBuilderDialog(true);
  });
  builderDialog?.addEventListener("click", (event) => { if (event.target === builderDialog) closeBuilderDialog(undefined); });
  builderDialog?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closeBuilderDialog(undefined); return; }
    if (event.key === "Tab") {
      const focusables: HTMLElement[] = [dialogInput, dialogCancel, dialogConfirm].filter((item): item is HTMLInputElement | HTMLButtonElement => Boolean(item && !item.hidden && !item.disabled));
      if (!focusables.length) return;
      const active = root.activeElement || document.activeElement;
      const index = focusables.indexOf(active as HTMLElement);
      const next = focusables[(index + (event.shiftKey ? -1 : 1) + focusables.length) % focusables.length];
      event.preventDefault();
      next?.focus();
      return;
    }
    if (event.key === "Enter" && (event.target === dialogInput || root.activeElement === dialogInput)) { event.preventDefault(); dialogConfirm?.click(); }
  });
  return openBuilderDialog;
}
