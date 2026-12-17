export const menuBarScrollbar = (selector: string) => `
  ${selector}{scrollbar-width:auto}
  ${selector}::-webkit-scrollbar{width:10px}
  ${selector}::-webkit-scrollbar-track{background:#20252b}
  ${selector}::-webkit-scrollbar-thumb{background:#a9b6c2;border:2px solid #20252b;border-radius:8px}
`;

export function fitMenuBarLabels(grid: HTMLElement, selector: string) {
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
