export const precedenceCss = `
      /* Canonical semantic element layer. Component rules provide layout; visual variants live here. */
      :host{--ui-text:#20243a;--ui-muted:#66708c;--ui-surface:#fff;--ui-border:#d8e1ef;--ui-accent:#0876d1;--ui-accent-strong:#075bb0;--ui-cyan:#13cde5;--ui-soft:#e8faff;--ui-danger:#a23b53;--ui-danger-soft:#fff7f8}
      button{box-sizing:border-box;min-height:40px;border:1px solid var(--ui-border);border-radius:8px;background:var(--ui-surface);color:var(--ui-accent-strong);font:inherit;font-weight:700;line-height:1.15;cursor:pointer}button:hover:not(:disabled){border-color:var(--ui-cyan);background:var(--ui-soft);color:var(--ui-accent-strong)}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--ui-cyan);outline-offset:2px}button:disabled{color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;cursor:not-allowed;opacity:1!important}
      .primary-action,#echo-create-dashboard,.deployment-actions>#echo-create-dashboard{color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important}.primary-action:hover:not(:disabled),#echo-create-dashboard:hover:not(:disabled){color:#fff!important;background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important}
      .danger-action,[data-remove-menu-bar-item],#remove-profile{color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important}.danger-action:hover:not(:disabled),[data-remove-menu-bar-item]:hover:not(:disabled),#remove-profile:hover:not(:disabled){background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important}
      .builder-app-header button:not(.primary-action):not(:disabled){color:#eafcff!important;background:rgba(255,255,255,.08)!important;border-color:#8adbea!important}.builder-app-header button:not(.primary-action):not(:disabled):hover{color:#fff!important;background:rgba(19,205,229,.18)!important;border-color:var(--ui-cyan)!important}
      .section-nav button,.menu-config button,#menu-controls button,.saved-card-library button,.rail-card button,.overview-panel button,.deployment-publish-panel button,.deployment-preview-panel button,.deployment-history-panel button,.builder-dialog-actions button,.camera-settings-close{color:var(--ui-accent-strong)!important;background:var(--ui-surface)!important;border-color:var(--ui-border)!important}.section-nav button:hover:not(:disabled),.menu-config button:hover:not(:disabled),#menu-controls button:hover:not(:disabled),.saved-card-library button:hover:not(:disabled),.rail-card button:hover:not(:disabled),.overview-panel button:hover:not(:disabled),.deployment-publish-panel button:hover:not(:disabled),.deployment-preview-panel button:hover:not(:disabled),.deployment-history-panel button:hover:not(:disabled),.builder-dialog-actions button:hover:not(:disabled),.camera-settings-close:hover:not(:disabled){color:var(--ui-accent-strong)!important;background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important}
      .eyebrow,.panel-heading .eyebrow{color:#006b9e!important}.editing-badge,.dash-library-tile small,.included-items-panel h4 em{color:var(--ui-accent-strong)!important;background:var(--ui-soft)!important}.readiness.ready,.deployment-readiness .ready,.rail-status.ready,.hero-state.ready{color:#063b5d!important;background:#d8f7ff!important}.section-nav button.active,.sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{color:#062653!important;background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important}.dash-library-tile.current{border-color:var(--ui-cyan)!important;background:#f2fcff!important;box-shadow:0 0 0 1px var(--ui-cyan)!important}
      .section-nav-toggle{min-height:32px!important;padding:4px 8px!important;border:0!important;border-bottom:1px solid var(--builder-line)!important;border-radius:0!important;background:transparent!important;color:var(--ui-accent-strong)!important}.section-nav-toggle:hover:not(:disabled){background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important}
      /* Shared page-heading hierarchy across Overview, Menus, Menu Bar, Setup and Deployment. */
      .section>h3,.quick-start>h3,#menu-controls>h3,#system-setup>h3,#echo-deployment>h3{margin:0 0 6px!important;color:var(--ui-text)!important;font-size:2rem!important;font-weight:800!important;letter-spacing:-.04em!important;line-height:1.1!important}.section>.hint,.quick-start>.hint,#menu-controls>.hint,#system-setup>.hint,#echo-deployment>.hint{margin:0 0 16px!important;color:var(--ui-muted)!important;font-size:.9rem!important;line-height:1.45!important}.overview-hero h2{margin:0 0 6px!important;color:var(--ui-text)!important;font-size:2rem!important;font-weight:800!important;letter-spacing:-.04em!important;line-height:1.1!important}.overview-hero-dash{margin:0 0 4px!important;color:var(--ui-accent-strong)!important;font-size:1.05rem!important;font-weight:700!important;line-height:1.25!important}.overview-hero>div>p:last-child{margin:0!important}
      /* The page heading is the single Overview title; suppress legacy hero markup
         that can survive a component refresh and otherwise duplicates it. */
      #quick-start>.overview-hero{display:none!important}
      /* Final palette closure for legacy deployment preview fallbacks. */
      .deployment-device-screen{background:linear-gradient(135deg,#b8cbf6,#0876d1 55%,#b8ecf7)!important}
      #echo-deployment #echo-create-dashboard:disabled{background:#edf1f7!important;color:var(--deployment-warning)!important;-webkit-text-fill-color:currentColor!important;opacity:1!important}
      .dash-apply-context strong{color:#062653!important}
      /* Menu-bar stat removal uses the same compact action contract as every
         other section button; destructive meaning comes from the label and
         placement, not an isolated pink/red visual variant. */
      #menu-controls [data-remove-status]{min-height:40px!important;padding:8px 12px!important;border:1px solid var(--ui-accent)!important;border-radius:8px!important;background:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;font:inherit!important;font-weight:700!important;line-height:1.15!important;opacity:1!important}
      #menu-controls [data-remove-status]:hover:not(:disabled){border-color:var(--ui-accent-strong)!important;background:var(--ui-accent-strong)!important;color:#fff!important;-webkit-text-fill-color:#fff!important}
      /* Keep the workspace shell in normal flow at tablet widths; the old
         lift caused oversized wrapper artifacts and content overlap. */
      @media(min-width:701px) and (max-width:900px){.section{transform:none!important}}
      /* Overview is a reading surface: retain white outlined cards while
         reserving saturated blue for explicit actions and active states. */
      .quick-start .quick-steps button,#setup-library .dash-library-tile{background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;border:1px solid var(--ui-border)!important;box-shadow:none!important}
      .quick-start .quick-steps button:hover:not(:disabled),#setup-library .dash-library-tile:hover:not(:disabled){background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important;color:var(--ui-accent-strong)!important}
      .section-nav button.active{box-shadow:none!important;border-left-color:var(--ui-cyan)!important}
      /* Reference-matched overview stepper: white cards, cyan progress rail,
         and light check badges instead of five solid blue tiles. */
      .quick-start .quick-steps{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:10px!important;padding:0!important;list-style:none!important}
      .quick-start .quick-steps li{position:relative;min-width:0}
      .quick-start .quick-steps li:not(:last-child)::after{content:"";position:absolute;top:16px;right:-5px;width:10px;height:2px;background:var(--ui-cyan)!important;z-index:0}
      .quick-start .quick-steps button{position:relative;z-index:1;display:flex!important;align-items:center;justify-content:center;gap:8px;width:100%!important;min-height:74px!important;padding:12px!important;text-align:center!important;background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;border:1px solid var(--ui-border)!important;border-radius:11px!important;box-shadow:none!important}
      .quick-start .quick-steps button::before{content:"✓"!important;display:inline-grid!important;place-items:center;width:28px;height:28px;margin:0!important;border-radius:8px;background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;font-size:.9rem;font-weight:900}
      .menu-workspace-list button[data-menu-focus]{background:var(--ui-surface)!important;color:var(--ui-text)!important;border:1px solid var(--ui-border)!important;border-radius:8px!important}
      .menu-workspace-list button[data-menu-focus].selected{background:var(--ui-soft)!important;color:var(--ui-text)!important;border-color:var(--ui-cyan)!important;box-shadow:inset 3px 0 var(--ui-cyan)!important}
      .menu-workspace-list button[data-menu-focus]:hover:not(:disabled){background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;border-color:var(--ui-cyan)!important}
      /* One attached active rail for both page navigation and menu selectors. */
      .section-nav button[data-section-target],
      .menu-workspace-list button[data-menu-focus]{position:relative!important;overflow:hidden!important;box-shadow:none!important}
      .section-nav button[data-section-target],
      .menu-workspace-list button[data-menu-focus]{margin:0!important;border-left:1px solid transparent!important;border-radius:8px!important}
      .section-nav button[data-section-target],
      .menu-workspace-list button[data-menu-focus]{box-sizing:border-box!important;border-left:4px solid transparent!important}
      .section-nav button[data-section-target]::before,
      .menu-workspace-list button[data-menu-focus]::before{content:""!important;position:absolute!important;left:0!important;top:4px!important;bottom:4px!important;width:4px!important;border-radius:0 999px 999px 0!important;background:transparent!important;transform:none!important}
      .section-nav button[data-section-target].active::before,
      .menu-workspace-list button[data-menu-focus].selected::before{background:var(--ui-cyan)!important}
      .section-nav button[data-section-target].active{border-color:var(--ui-cyan)!important;background:var(--ui-soft)!important;color:var(--ui-text)!important}
      .menu-workspace-list button[data-menu-focus].selected{border-color:var(--ui-cyan)!important;background:var(--ui-soft)!important;color:var(--ui-text)!important;box-shadow:none!important}
      .section-nav button[data-section-target]::before,
      .menu-workspace-list button[data-menu-focus]::before{display:none!important}
      .section-nav button[data-section-target].active,
      .menu-workspace-list button[data-menu-focus].selected{border-left-color:var(--ui-cyan)!important;box-shadow:none!important}
      /* Only the current page may carry the active visual treatment. */
      .section-nav button[data-section-target].active:not([aria-current="page"]),
      .section-nav button[data-section-target]:focus:not([aria-current="page"]),
      .section-nav button[data-section-target]:hover:not([aria-current="page"]){
        background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;
        border-color:var(--ui-border)!important;border-left-color:transparent!important;
        box-shadow:none!important
      }
      /* The persistent menu selector has an outer panel plus an inner list.
         Keep one effective 10px inset, matching page navigation exactly. */
      .sidebar-menu-panel .menu-workspace-list{padding:2px!important}
      /* Deployment must reflow before the viewport can clip the right column. */
      #echo-deployment{min-width:0!important;overflow:visible!important}
      #echo-deployment .deployment-layout{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;min-width:0!important}
      #echo-deployment .deployment-layout>*{min-width:0!important;max-width:100%!important;box-sizing:border-box!important}
      #echo-deployment .deployment-settings-panel select,
      #echo-deployment .deployment-settings-panel input,
      #echo-deployment .deployment-settings-panel textarea{max-width:100%!important;min-width:0!important;box-sizing:border-box!important}
      @media(max-width:900px){
        #echo-deployment .deployment-layout{grid-template-columns:minmax(0,1fr)!important;display:grid!important}
        #echo-deployment .deployment-layout>.deployment-column-left,
        #echo-deployment .deployment-layout>.deployment-column-right,
        #echo-deployment .deployment-layout>.deployment-settings-panel,
        #echo-deployment .deployment-layout>.dashcast-settings,
        #echo-deployment .deployment-layout>.deployment-publish-panel{grid-column:1/-1!important;width:100%!important}
        #echo-deployment .deployment-settings-panel>.row{grid-template-columns:minmax(0,1fr)!important;width:100%!important}
        #echo-deployment .deployment-settings-panel>.row>label,
        #echo-deployment .deployment-settings-panel>.row>select{min-width:0!important;width:100%!important}
        #echo-deployment .deployment-settings-panel .row:has(#echo-idle){display:flex!important;align-items:center!important;justify-content:space-between!important}
      }
      /* Tablet widths use the same non-overlapping flow as mobile. */
      @media(min-width:701px) and (max-width:900px){
        .section-nav{float:none!important;position:static!important;width:100%!important;margin:0 0 14px!important;box-sizing:border-box!important}
        .sidebar-menu-panel{float:none!important;clear:both!important;width:100%!important;margin:0 0 14px!important;box-sizing:border-box!important}
        .sidebar-menu-panel,.sidebar-menu-panel .menu-workspace-list{height:auto!important;min-height:0!important;max-height:none!important}
        .sidebar-menu-panel{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important}
        .sidebar-menu-panel .menu-workspace-list{background:var(--ui-surface)!important;border:1px solid var(--ui-border)!important;box-shadow:none!important}
        .section-nav.collapsed{width:100%!important;margin:0 0 14px!important}
        .section-nav.collapsed + .sidebar-menu-panel{width:100%!important;margin:0 0 14px!important}
        .section-nav ~ .section,
        #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{display:block!important;clear:both!important;float:none!important;width:100%!important;max-width:none!important;margin-left:0!important;margin-right:0!important;transform:none!important;box-sizing:border-box!important}
      }
      .sidebar-menu-panel[hidden]{display:none!important}
      @media(max-width:700px){.quick-start .quick-steps{grid-template-columns:1fr!important}.quick-start .quick-steps li:not(:last-child)::after{display:none!important}}
      #quick-start ol.quick-steps>li>button{background:#fff!important;background-color:#fff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      #quick-start ol.quick-steps>li>button::before{content:"✓"!important;background:#e8faff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important}
      #dashboard-content .menu-workspace-list button[data-menu-focus]{background:#fff!important;background-color:#fff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      #dashboard-content .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;background-color:#e8faff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border-color:#13cde5!important;box-shadow:inset 3px 0 #13cde5!important}
      #dashboard-content .menu-workspace-list button[data-menu-focus] strong,#dashboard-content .menu-workspace-list button[data-menu-focus] small,#dashboard-content .menu-workspace-list button[data-menu-focus] span{color:inherit!important;-webkit-text-fill-color:inherit!important}
      #dashboard-content .menu-workspace-list #add-menu{background:#fff!important;background-color:#fff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important;border:1px dashed #13cde5!important}
      :host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus]{background:#fff!important;background-color:#fff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      :host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected{background:#e8faff!important;background-color:#e8faff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border-color:#13cde5!important;box-shadow:inset 3px 0 #13cde5!important}
      :host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] strong,:host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] small,:host .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] span{color:inherit!important;-webkit-text-fill-color:inherit!important}
      :host .sidebar-menu-panel .menu-workspace-list #add-menu{background:#fff!important;background-color:#fff!important;color:#075bb0!important;-webkit-text-fill-color:#075bb0!important;border:1px dashed #13cde5!important}
      button[data-menu-focus]{background:#fff!important;background-color:#fff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border:1px solid #d8e1ef!important;box-shadow:none!important}
      button[data-menu-focus].selected{background:#e8faff!important;background-color:#e8faff!important;color:#20243a!important;-webkit-text-fill-color:#20243a!important;border-color:#13cde5!important;box-shadow:inset 3px 0 #13cde5!important}
      button[data-menu-focus] strong,button[data-menu-focus] small,button[data-menu-focus] span{color:inherit!important;-webkit-text-fill-color:inherit!important}
      /* Keep detection editors readable across browsers/themes.  Do not rely on
         inherited HA surface/text variables for an expanded details panel. */
      .detection-settings details.toggle-config{background:var(--ui-surface)!important;color:var(--ui-text)!important;border:1px solid var(--ui-border)!important}
      .detection-settings details.toggle-config>summary{color:var(--ui-text)!important;background:var(--ui-surface)!important}
      .detection-settings details.toggle-config label{color:var(--ui-text)!important}
      .detection-settings details.toggle-config input[type=text],.detection-settings details.toggle-config select{background:#fff!important;color:var(--ui-text)!important;border-color:var(--ui-border)!important}
      /* Custom colour overrides are intentionally disabled; all UI colour comes
         from the shared palette tokens. */
      input[type=color]{display:none!important;pointer-events:none!important}
      /* One button contract across every Builder page. Only semantic variants and compact icon controls may differ. */
      button:not([data-menu-focus]):not(.section-nav-toggle):not(.section-nav button):not(.menu-bar-preview button):not(.header-grid button):not(.echo-preview-tiles button):not(.primary-action):not(.danger-action):not(.camera-settings-cog):not([data-camera-move]):not([data-camera-size]):not([data-native-move]):not([data-native-size]):not(.preview-tile-actions button):not(.preview-camera-overlay-actions button){min-height:40px!important;padding:9px 14px!important;border:1px solid var(--ui-accent)!important;border-radius:8px!important;background:var(--ui-accent)!important;color:#fff!important;font:inherit!important;font-size:.82rem!important;font-weight:700!important;line-height:1.15!important;box-shadow:none!important}button:not([data-menu-focus]):not(.section-nav-toggle):not(.section-nav button):not(.menu-bar-preview button):not(.header-grid button):not(.echo-preview-tiles button):not(.primary-action):not(.danger-action):not(:disabled):not(.camera-settings-cog):not([data-camera-move]):not([data-camera-size]):not([data-native-move]):not([data-native-size]):not(.preview-tile-actions button):not(.preview-camera-overlay-actions button):hover{background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important;color:#fff!important}.primary-action,#header-save-profile{min-width:140px!important;min-height:40px!important;padding:9px 14px!important;border-radius:8px!important;font-size:.82rem!important;font-weight:700!important;line-height:1.15!important}.menu-bar-preview-tools>[data-preview-save-draft],.preview-layout-settings>[data-preview-save-draft],.preview-layout-settings>.preview-reset-layout{width:auto!important;min-width:140px!important;justify-self:end}.danger-action,[data-remove-menu-bar-item]{min-height:40px!important;padding:9px 14px!important;border-radius:8px!important;font-size:.82rem!important;font-weight:700!important;line-height:1.15!important}
      #setup-library #add-profile,#setup-library #copy-profile,#setup-library #remove-profile{color:#fff!important;-webkit-text-fill-color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important}
      #setup-library button:disabled{color:#fff!important;-webkit-text-fill-color:#fff!important;background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;opacity:1!important}
      /* Final contrast corrections for workspace menu rows and deployment preview actions. */
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus],
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected,
      .sidebar-menu-panel .menu-workspace-list #add-menu {
        background:var(--ui-surface)!important;border-color:var(--ui-border)!important;color:var(--ui-text)!important;-webkit-text-fill-color:var(--ui-text)!important
      }
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus].selected {
        background:var(--ui-soft)!important;border-color:var(--ui-cyan)!important;box-shadow:inset 3px 0 var(--ui-cyan)!important
      }
      #echo-deployment #open-applied-preview {
        background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important
      }
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] strong,
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] small,
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] span,
      .sidebar-menu-panel .menu-workspace-list #add-menu {
        color:var(--ui-text)!important;-webkit-text-fill-color:var(--ui-text)!important;opacity:1!important
      }
      .sidebar-menu-panel .menu-workspace-list #add-menu { color:var(--ui-accent-strong)!important;-webkit-text-fill-color:var(--ui-accent-strong)!important;border-style:dashed!important;border-color:var(--ui-cyan)!important }
      .sidebar-menu-panel .menu-workspace-list button[data-menu-focus] .menu-number {
        color:var(--ui-text)!important;-webkit-text-fill-color:var(--ui-text)!important;font-weight:900!important;opacity:1!important
      }
      #echo-deployment #open-applied-preview:disabled,
      #echo-deployment .deployment-preview-panel button:disabled {
        background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;opacity:1!important
      }
      /* Final section-action contract: section controls are blue with readable white labels.
         Workspace navigation and compact preview/icon controls intentionally keep their own treatment. */
      #system-setup button:not(.section-nav-toggle),
      #menu-controls .menu-toggles > button,
      #menu-controls .menu-toggles .row > button,
      #menu-controls .menu-toggles .action-library-item > button,
      .menu-config > .row > button,
      .menu-config .content-picker button,
      #echo-deployment .deployment-actions > button,
      #echo-deployment .deployment-context button,
      #echo-deployment .deployment-history-panel button,
      #echo-deployment details button,
      #setup-library #add-profile,#setup-library #copy-profile,#setup-library #remove-profile {
        min-height:40px!important;padding:9px 14px!important;border:1px solid var(--ui-accent)!important;border-radius:8px!important;
        background:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;font:inherit!important;
        font-size:.82rem!important;font-weight:700!important;line-height:1.15!important;box-shadow:none!important
      }
      #system-setup button:hover:not(:disabled),
      #menu-controls .menu-toggles > button:hover:not(:disabled),
      #menu-controls .menu-toggles .row > button:hover:not(:disabled),
      #menu-controls .menu-toggles .action-library-item > button:hover:not(:disabled),
      .menu-config > .row > button:hover:not(:disabled),
      .menu-config .content-picker button:hover:not(:disabled),
      #echo-deployment .deployment-actions > button:hover:not(:disabled),
      #echo-deployment .deployment-context button:hover:not(:disabled),
      #echo-deployment .deployment-history-panel button:hover:not(:disabled),
      #echo-deployment details button:hover:not(:disabled),
      #setup-library #add-profile:hover:not(:disabled),#setup-library #copy-profile:hover:not(:disabled),#setup-library #remove-profile:hover:not(:disabled) {
        background:var(--ui-accent-strong)!important;border-color:var(--ui-accent-strong)!important;color:#fff!important;-webkit-text-fill-color:#fff!important
      }
      #system-setup button:disabled,
      #menu-controls .menu-toggles > button:disabled,
      #menu-controls .menu-toggles .row > button:disabled,
      #echo-deployment .deployment-actions > button:disabled,
      #echo-deployment .deployment-context button:disabled,
      #echo-deployment .deployment-history-panel button:disabled,
      #echo-deployment details button:disabled,
      #setup-library button:disabled {
        background:var(--ui-accent)!important;border-color:var(--ui-accent)!important;color:#fff!important;-webkit-text-fill-color:#fff!important;opacity:1!important
      }
      /* Keep the rail in normal flow at tablet widths; it must never cover page content. */
      @media(min-width:701px) and (max-width:900px){.section{margin-left:252px!important;margin-top:0!important;padding-top:18px!important;transform:none!important}}
      /* Final visual precedence: these selectors intentionally sit after the
         broad canonical button contract so the Overview and menu selectors
         cannot be recolored by a later high-specificity fallback. */
      .quick-start .quick-steps{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:10px!important;padding:0!important;list-style:none!important}
      .quick-start .quick-steps li{position:relative;min-width:0}
      .quick-start .quick-steps li:not(:last-child)::after{content:""!important;position:absolute!important;top:16px!important;right:-5px!important;width:10px!important;height:2px!important;background:var(--ui-cyan)!important;z-index:0!important}
      .quick-start .quick-steps button{position:relative!important;z-index:1!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;width:100%!important;min-height:74px!important;padding:12px!important;text-align:center!important;background:var(--ui-surface)!important;color:var(--ui-accent-strong)!important;border:1px solid var(--ui-border)!important;border-radius:11px!important;box-shadow:none!important}
      .quick-start .quick-steps button::before{content:"✓"!important;display:inline-grid!important;place-items:center!important;width:28px!important;height:28px!important;margin:0!important;border-radius:8px!important;background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;font-size:.9rem!important;font-weight:900!important}
      .menu-workspace-list button[data-menu-focus]{background:var(--ui-surface)!important;color:var(--ui-text)!important;border:1px solid var(--ui-border)!important;border-radius:8px!important}
      .menu-workspace-list button[data-menu-focus].selected{background:var(--ui-soft)!important;color:var(--ui-text)!important;border-color:var(--ui-cyan)!important;box-shadow:inset 3px 0 var(--ui-cyan)!important}
      .menu-workspace-list button[data-menu-focus]:hover:not(:disabled){background:var(--ui-soft)!important;color:var(--ui-accent-strong)!important;border-color:var(--ui-cyan)!important}
      @media(max-width:700px){.quick-start .quick-steps{grid-template-columns:1fr!important}.quick-start .quick-steps li:not(:last-child)::after{display:none!important}}
      .deployment-standard-panel{gap:8px!important}.deployment-standard-panel details{margin:0;padding:0;background:transparent;border:0;box-shadow:none}.deployment-standard-panel details>summary{padding:0;font-weight:750;color:var(--ui-text)}.deployment-standard-panel details[open]>summary{margin-bottom:8px}.deployment-standard-panel>.hint{margin:0;padding:8px 0 0;border-top:1px solid var(--ui-border);line-height:1.35}
       /* The persistent menu selector and page section are layout wrappers,
          not cards. Keep their own surface/shadow out of the content flow so
          only the selector, editor, and preview panels carry framing. */
       #dashboard-content,.menus-workspace,.menu-workspace-editor,.sidebar-menu-panel{box-shadow:none!important}
       /* Every page section is a flow wrapper; only its child panels should
          carry a border, background, or elevation. */
       .section{background:transparent!important;border:0!important;box-shadow:none!important}
       #dashboard-content{background:transparent!important;border:0!important}
       .sidebar-menu-panel{background:transparent!important;border:0!important;padding:0!important;min-height:0!important;height:auto!important}
       .sidebar-menu-panel .menu-workspace-list{background:var(--ui-surface)!important;border:1px solid var(--ui-border)!important;box-shadow:none!important;min-height:0!important;height:auto!important}
       /* System Setup uses the same content column as Menu Bar. Its legacy
          960px card cap could exceed the available column and slide beneath
          the persistent navigation at narrower widths. */
       #system-setup{min-width:0!important;max-width:none!important;box-sizing:border-box!important}
       #system-setup>.system-setup-card{width:100%!important;max-width:none!important;box-sizing:border-box!important}
       /* When the navigation is in its vertical layout, reserve its full
          width before System Setup starts; otherwise the section begins under
          the rail even though the cards themselves are correctly sized. */
       @media(min-width:701px){#system-setup{margin-left:252px!important;margin-right:16px!important}}
       @media(min-width:1101px){#system-setup{margin-left:232px!important;margin-right:24px!important}}
       @media(min-width:701px) and (max-width:1100px){
         #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{
           margin-left:252px!important;margin-right:16px!important;width:calc(100% - 268px)!important;
           max-width:none!important;box-sizing:border-box!important;transform:none!important
         }
       }
       @media(min-width:1101px){
         #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{
           margin-left:232px!important;margin-right:24px!important;width:auto!important;
           max-width:none!important;box-sizing:border-box!important;transform:none!important
         }
       }
       /* The builder is embedded in a finite HA card. Prevent any child grid
          or control from widening the host and creating a page scrollbar. */
       :host{display:block!important;max-width:100%!important;overflow-x:hidden!important}
       #quick-start,#setup-library,#dashboard-content,#system-setup,#menu-controls,#echo-deployment{
         min-width:0!important;overflow-x:hidden!important
       }
       @media(min-width:701px){
         /* The persistent menu selector is a sidebar companion, not a
            preceding block that should push the Menus page down or sideways. */
         #dashboard-content{clear:none!important;float:none!important}
       }`;
