import { menuBarScrollbar } from "./header-style";

interface CanvasSizing {
  scrolling: boolean;
  columns: number;
  rowHeight: number;
  gridGap: number;
}

export function canvasMarkup({ scrolling, columns, rowHeight, gridGap }: CanvasSizing) {
  return `<style>:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "visible" : "hidden"}}.shell{width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow:${scrolling ? "auto" : "hidden"};scrollbar-width:${scrolling ? "thin" : "none"}}.canvas{display:grid;width:100%;max-width:100%;min-width:0;box-sizing:border-box;grid-template-columns:repeat(${columns},minmax(0,1fr));grid-auto-rows:minmax(${rowHeight}px,auto);gap:${gridGap}px;padding:0 4px;align-items:stretch}.item{container-type:inline-size;min-width:0;max-width:100%;width:100%;height:100%;min-height:${rowHeight}px;box-sizing:border-box;overflow:hidden;border-radius:10px}.item>[data-canvas-child]{display:block;width:100%;height:100%;min-height:100%;min-width:0;max-width:100%}:host([data-fit-preview]){height:100%!important;min-height:0}:host([data-fit-preview]) .shell,:host([data-fit-preview]) .canvas{height:100%;min-height:0}:host([data-fit-preview]) .canvas{grid-auto-rows:minmax(0,1fr)}:host([data-fit-preview]) .item{min-height:0!important}.item > .header-canvas-tile{box-sizing:border-box;display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;align-self:stretch;justify-content:center;gap:6px;line-height:1;width:100%;height:100%;min-height:0;margin:0;padding:4px 8px;background:#20252b;color:#f5f7fa;font-family:var(--paper-font-body1_-_font-family,Arial,sans-serif);font-size:clamp(12px,2vw,18px);font-weight:400;border-radius:10px;overflow:hidden}.header-canvas-tile>span{display:block;flex:0 1 auto;align-self:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1}.header-canvas-tile.active{background:var(--primary-color,#03a9f4);color:#fff}.header-canvas-tile.kind-stat{justify-content:flex-start}.header-canvas-tile.has-icon{display:grid;grid-template-columns:24px minmax(0,1fr);justify-content:start}.header-canvas-tile.kind-heading{font-size:clamp(12px,2vw,18px)}.header-canvas-tile>svg,.header-canvas-tile>ha-icon{align-self:center;width:24px;height:24px;flex:none}.canvas-settings-cog{position:absolute;top:50%;right:calc(50% - 26px);transform:translateY(-50%);z-index:5;display:grid;place-items:center;box-sizing:border-box;width:24px;height:24px;padding:0;border:1px solid #fff;border-radius:5px;background:#17212dd9;color:#fff;line-height:0;cursor:pointer}.canvas-settings-cog svg,.canvas-move-handle svg{display:block;width:16px;height:16px;fill:currentColor;flex:none}.canvas-settings-cog:hover,.canvas-settings-cog:focus-visible{background:#086f91;outline:2px solid #fff;outline-offset:1px}.canvas-move-handle{position:absolute;top:50%;right:calc(50% + 2px);transform:translateY(-50%);z-index:5;display:grid;place-items:center;box-sizing:border-box;width:24px;height:24px;margin:0;padding:0;border:1px solid #fff;border-radius:5px;background:#17212dd9;color:#fff;line-height:0;font:inherit;appearance:none;cursor:grab;user-select:none;touch-action:none}.canvas-move-handle[aria-pressed="true"]{background:#087f9d;outline:2px solid #fff;outline-offset:1px}.canvas-move-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}.canvas-move-handle:active{cursor:grabbing}.canvas-resize-handle{position:absolute;right:4px;bottom:4px;z-index:5;width:24px;height:24px;cursor:nwse-resize;border-right:3px solid #fff;border-bottom:3px solid #fff;filter:drop-shadow(0 1px 2px #000);box-sizing:border-box;touch-action:none}.canvas-resize-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}</style><section class="shell" aria-label="Menu canvas"><div class="canvas"></div></section>`;
}

export function appendPlacementStyle(
  root: ShadowRoot,
  config: { readonly header_grid?: boolean; readonly builder_controls?: boolean },
  columns: number,
  rowHeight: number,
) {
  const placementStyle = document.createElement("style");
  placementStyle.textContent = `.canvas{position:relative}.item[data-canvas-selected-move="true"],.item[data-canvas-selected-resize="true"]{outline:3px solid #03a9f4;outline-offset:-3px;box-shadow:inset 0 0 0 2px #03a9f4,0 0 18px 3px rgba(3,169,244,.58);z-index:6}.canvas-drop-preview,.canvas-resize-preview{position:absolute;z-index:7;box-sizing:border-box;pointer-events:none;border:3px solid #03a9f4;border-radius:10px;background:rgba(3,169,244,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 0 8px 2px rgba(3,169,244,.75),0 0 22px 5px rgba(3,169,244,.45)}.canvas-drop-preview.is-blocked{border-color:#ff6b6b;background:rgba(255,80,80,.18);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),0 0 12px 3px rgba(255,80,80,.65)}.canvas-drop-preview[hidden]{display:none!important}@media(prefers-reduced-motion:no-preference){.canvas-drop-preview,.canvas-resize-preview{transition:left 70ms linear,top 70ms linear,width 70ms linear,height 70ms linear}}`;
  if (config.header_grid) {
    placementStyle.textContent += `.item[data-canvas-kind^="menu-"] .header-canvas-tile{justify-content:flex-start;padding:8px 10px;border-radius:10px}.item[data-canvas-kind="menu-stat"] .header-canvas-tile{padding-left:14px;gap:8px}.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle,.item[data-canvas-kind^="menu-"] .canvas-resize-handle{opacity:0;pointer-events:none;transition:opacity 120ms ease}.item[data-canvas-kind^="menu-"]:hover .canvas-settings-cog,.item[data-canvas-kind^="menu-"]:hover .canvas-move-handle,.item[data-canvas-kind^="menu-"]:hover .canvas-resize-handle,.item[data-canvas-kind^="menu-"]:focus-within .canvas-settings-cog,.item[data-canvas-kind^="menu-"]:focus-within .canvas-move-handle,.item[data-canvas-kind^="menu-"]:focus-within .canvas-resize-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-move-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-move="true"] .canvas-resize-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-move-handle,.item[data-canvas-kind^="menu-"][data-canvas-selected-resize="true"] .canvas-resize-handle{opacity:1;pointer-events:auto}@media(hover:none){.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle,.item[data-canvas-kind^="menu-"] .canvas-resize-handle{opacity:1;pointer-events:auto}}`;
  } else {
    placementStyle.textContent += `.item[data-canvas-kind^="menu-"] .header-canvas-tile{padding:2px 8px 26px}.item[data-canvas-kind^="menu-"] .canvas-settings-cog,.item[data-canvas-kind^="menu-"] .canvas-move-handle{top:calc(50% + 9px)}`;
  }
  if (config.header_grid) {
    placementStyle.textContent += `@container (max-width:64px){.item[data-canvas-kind^="menu-"] > .header-canvas-tile,.item[data-canvas-kind^="menu-"] > .header-canvas-tile.has-icon{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:2px;padding:1px}.item[data-canvas-kind^="menu-"] > .header-canvas-tile>svg,.item[data-canvas-kind^="menu-"] > .header-canvas-tile>ha-icon{width:12px!important;height:12px!important}.item[data-canvas-kind^="menu-"] > .header-canvas-tile>span{display:-webkit-box;align-self:center;box-sizing:border-box;flex:1 1 0%;min-width:0;max-width:100%;white-space:normal;overflow:hidden;text-overflow:clip;overflow-wrap:anywhere;word-break:normal;text-align:center;font-size:8px;line-height:1.05;-webkit-box-orient:vertical;-webkit-line-clamp:3}}`;
  }
  if (config.builder_controls) {
    placementStyle.textContent += `.canvas .item .canvas-move-handle{left:calc(50% - 26px)!important;right:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}.canvas .item .canvas-settings-cog{left:calc(50% + 2px)!important;right:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important}.canvas .item[data-canvas-selected-move="true"],.canvas .item[data-canvas-selected-resize="true"]{outline:3px solid #03a9f4!important;box-shadow:inset 0 0 0 2px #03a9f4,0 0 18px 3px rgba(3,169,244,.75)!important}.canvas{background-image:repeating-linear-gradient(to right,rgba(3,169,244,.28) 0,rgba(3,169,244,.28) 1px,transparent 1px,transparent calc(100% / ${columns})),repeating-linear-gradient(to bottom,rgba(3,169,244,.28) 0,rgba(3,169,244,.28) 1px,transparent 1px,transparent ${rowHeight}px);background-origin:content-box;background-clip:content-box}`;
  }
  if (config.builder_controls && !config.header_grid) {
    placementStyle.textContent += `
        @media (max-width:601px) {
          .canvas .item > :is(.canvas-move-handle, .canvas-settings-cog, .canvas-resize-handle) {
            display:none;
          }
        }
      `;
  }
  if (config.header_grid && config.builder_controls) {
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
  if (!config.builder_controls && !config.header_grid) {
    // Playback in Fit mode uses only the rows reached by tiles. The editor
    // retains its configured rows so empty positions remain drop targets.
    placementStyle.textContent += `:host([data-fit-preview]) .canvas { grid-template-rows: none !important; }`;
  }
  root.appendChild(placementStyle);
}

export function appendCanvasScrollbar(root: ShadowRoot) {
  const scrollbar = document.createElement("style");
  scrollbar.textContent = menuBarScrollbar(".shell");
  root.append(scrollbar);
}
