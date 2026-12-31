import type { Hass } from "./ha";
import { styles } from "./tile-markup";

export class EchoCameraTile extends HTMLElement {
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
    label.textContent = image.alt;
    tile.append(image, badge);
    if (overlay.show !== false) tile.append(label);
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
