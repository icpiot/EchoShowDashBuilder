export type Hass = {
  states: Record<string, any>;
  services?: Record<string, Record<string, any>>;
  callService?: (domain: string, service: string, data: Record<string, unknown>) => Promise<unknown>;
  callWS?: (message: Record<string, unknown>) => Promise<any>;
  connection?: { sendMessagePromise?: (message: Record<string, unknown>) => Promise<any> };
};

export type EchoTarget = {
  key: string;
  label: string;
  dashboard: string;
  dashboardToShow: string;
  idle: string;
  canAttach: boolean;
  attachMode: "service" | "entities";
  actionPrefix: string;
  hasServerService: boolean;
  presentationControls: Array<{ key: string; label: string; entity: string; domain: string }>;
};

export type DashboardDestination = { path: string; label: string };
export type ManagedDashboard = { id: string; title: string; url_path: string; target?: string; menuBarKey?: string };
