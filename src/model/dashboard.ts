import type { EchoCardLibraryEntry } from "../card-library";

export interface EchoDashboardConfig {
  title?: string;
  echo_managed?: boolean;
  saved_profiles?: EchoSavedDashboardProfile[];
  active_profile_id?: string;
  min_tile_width?: number;
  menus?: EchoMenuConfig[];
  /** Menu opened first when the Dash loads. Falls back to the first menu. */
  default_menu_id?: string;
  /** Stateful controls shown alongside the menu buttons. */
  menu_toggles?: EchoMenuToggleConfig[];
  /** Read-only menu-bar values, optionally tappable. */
  menu_statuses?: EchoMenuStatusConfig[];
  /** Shared grid used to arrange menu headings, stats, and toggles in the header. */
  menu_bar_layout?: EchoMenuBarLayout;
  /** Default active colour for the selected menu heading. */
  menu_bar_active_color?: string;
  included_cameras?: string[];
  included_lights?: string[];
  included_temperatures?: string[];
  menu?: string[];
  /** Enabled and Disabled write an explicit NemesisRE Kiosk Mode override; Inherit omits it. */
  kiosk_mode?: KioskModeSetting | boolean;
  camera_overlays?: Record<string, { show?: boolean; horizontal?: string; vertical?: string }>;
  camera_spans?: Record<string, number>;
  camera_heights?: Record<string, number>;
  camera_order?: string[];
  camera_layout_mode?: "auto" | "manual";
  camera_positions?: Record<string, { row: number; column: number }>;
  refresh_interval?: number;
  camera_refresh_interval?: number;
  camera_refresh_intervals?: Record<string, number>;
  /** Detection entity per camera; the shared visual treatment is below. */
  camera_person_entities?: Record<string, string>;
  /** One visual treatment shared by every camera tile on this Dash. */
  person_detection?: { animation?: "solid" | "soft-pulse" | "beacon" | "corner" | "glow-badge" | "none"; color?: string; show_badge?: boolean; badge_text?: string };
  /** Reusable alert types, styled once for the whole Dash. */
  detection_types?: EchoDetectionType[];
  /** One or more detection signals per camera. */
  camera_detections?: Record<string, EchoCameraDetection[]>;
  /** Reusable TECHO5 camera buttons. */
  action_library?: EchoCameraAction[];
  /** Ordered reusable action ids assigned per camera. */
  camera_actions?: Record<string, string[]>;
  /** Target Echo key, used to route camera taps to its native RTSP viewer. */
  echo_target?: string;
  echo_mode?: string;
  echo_dashboard_when_idle?: boolean;
  dashcast_url?: string;
  /** Shared TECHO5 DashCast host:port reused by every saved Dash. */
  dashcast_server_address?: string;
  dashcast_enabled?: boolean;
  card_holder_url_path?: string;
  card_library?: EchoCardLibraryEntry[];
  /** Resolved card configurations captured from the builder-only holder at apply time. */
  lovelace_cards?: Record<string, Record<string, unknown>>;
}

export interface EchoCameraAction {
  id: string;
  label: string;
  service: string;
  target_entity?: string;
  icon?: string;
  enabled?: boolean;
}

export interface EchoSavedDashboardProfile {
  id: string;
  /** Permanent library key. It is chosen on Add/Copy and never renamed. */
  name: string;
  /** Complete per-Dash configuration. Older profiles use the legacy fields below. */
  settings?: Partial<EchoDashboardConfig>;
  menus: EchoMenuConfig[];
  default_menu_id?: string;
  menu_toggles?: EchoMenuToggleConfig[];
  menu_statuses?: EchoMenuStatusConfig[];
  menu_bar_layout?: EchoMenuBarLayout;
  menu_bar_active_color?: string;
  camera_order?: string[];
  camera_layout_mode?: "auto" | "manual";
  camera_positions?: Record<string, { row: number; column: number }>;
  camera_overlays?: Record<string, { show?: boolean; horizontal?: string; vertical?: string }>;
  camera_spans?: Record<string, number>;
  camera_heights?: Record<string, number>;
  camera_refresh_interval?: number;
  camera_refresh_intervals?: Record<string, number>;
  camera_person_entities?: Record<string, string>;
  person_detection?: EchoDashboardConfig["person_detection"];
  detection_types?: EchoDetectionType[];
  camera_detections?: Record<string, EchoCameraDetection[]>;
  action_library?: EchoCameraAction[];
  camera_actions?: Record<string, string[]>;
  kiosk_mode?: KioskModeSetting;
  echo_target?: string;
  echo_mode?: string;
  echo_dashboard_when_idle?: boolean;
}

export interface EchoDetectionType {
  id: string;
  label: string;
  match?: string;
  animation?: "solid" | "soft-pulse" | "beacon" | "corner" | "glow-badge" | "none";
  color?: string;
  show_badge?: boolean;
  badge_text?: string;
}

export interface EchoCameraDetection { id: string; type_id: string; entity: string; }

export interface EchoMenuToggleConfig {
  id: string;
  label: string;
  on_label?: string;
  off_label?: string;
  icon?: string;
  /** Optional entity whose changing state chooses the displayed icon. */
  icon_entity?: string;
  /** Horizontal alignment of the icon and label inside the toggle button. */
  icon_placement?: "left" | "center" | "right";
  state_entity: string;
  /** The two edge groups keep navigation in the centre of the menu bar. */
  placement?: "left" | "right";
  order?: number;
  active_color?: string;
  /** A Script toggle runs the selected scripts; an Automation toggle triggers the selected automations. */
  type?: "script" | "automation";
  on_target?: string;
  off_target?: string;
  subtitle?: string;
  confirm?: boolean;
  off_long_press?: boolean;
  hide_unavailable?: boolean;
  on_service?: string;
  on_service_data?: string;
  off_service?: string;
  off_service_data?: string;
  /** Also changes the state entity after the selected action has run. */
  sync_state?: boolean;
}

export interface EchoMenuStatusConfig {
  id: string;
  label?: string;
  icon?: string;
  icon_entity?: string;
  type: "time" | "entity" | "call";
  /** Keeps temperature and general sensor pickers distinct in the builder. */
  sensor_kind?: "temperature" | "sensor";
  time_format?: "12" | "24";
  entity?: string;
  /** Legacy fields retained when older Dash files are loaded. New layouts use menu_bar_layout. */
  placement?: "left" | "right";
  /** Alignment of the complete icon-and-text control. */
  alignment?: "left" | "center" | "right";
  order?: number;
  action?: "none" | "navigate" | "service";
  destination?: string;
  service?: string;
  call_device?: string;
  call_type?: "voice" | "video";
}

export interface EchoMenuBarLayout {
  columns?: number;
  rows?: number;
  overflow?: "fixed" | "scroll";
  item_layouts?: Record<string, { row?: number; column?: number; width?: number; height?: number; font_size?: number; color?: string; alignment?: "left" | "center" | "right" }>;
}

export type KioskModeSetting = "enabled" | "disabled" | "inherit";

export interface EchoMenuConfig {
  id: string;
  label: string;
  icon?: string;
  /** Optional entity whose changing state chooses the displayed icon. */
  icon_entity?: string;
  /** Horizontal alignment of the icon and label inside the menu button. */
  icon_placement?: "left" | "center" | "right";
  cameras?: string[];
  lights?: string[];
  temperatures?: string[];
  action?: "view" | "navigate";
  destination?: string;
  source?: "menu" | "lovelace_card";
  /** Multiple native cards may share one Echo menu. */
  lovelace_card_ids?: string[];
  /** @deprecated Kept so existing saved menus load unchanged. */
  lovelace_card_id?: string;
  /** Per-menu presentation of copied Lovelace cards on the Echo. */
  lovelace_card_layouts?: Record<string, { order?: number; width?: number; height?: number }>;
  /** Whether the content below the fixed menu bar scales to fit or scrolls. */
  content_overflow?: "fit" | "scroll";
  /** Optional fixed content grid columns; omitted keeps automatic layout. */
  columns?: number;
  /** Optional fixed content grid rows; omitted keeps automatic layout. */
  rows?: number;
  /** Placement mode for this menu's tiles. */
  layout_mode?: "auto" | "manual";
  /** Optional per-menu native tile arrangement, keyed by entity id. */
  item_layouts?: Record<string, { order?: number; width?: number; height?: number }>;
  /** Shared canvas order for all menu content types. IDs are prefixed by type. */
  canvas_order?: string[];
  /** Shared canvas sizing keyed by the prefixed canvas item ID. */
  canvas_layouts?: Record<string, { width?: number; height?: number; row?: number; column?: number }>;
}
