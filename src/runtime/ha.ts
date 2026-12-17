export type HassCallEvent = { data?: { kind?: string; direction?: string; device?: string; peer?: string; event?: string; reason?: string } };

export type Hass = { services?: Record<string, Record<string, unknown>>; states: Record<string, any>; hassUrl?: string; callWS?: (msg: any) => Promise<any>; callService?: (domain: string, service: string, data: Record<string, unknown>) => Promise<unknown>; connection?: { subscribeEvents?: (callback: (event: HassCallEvent) => void, type: string) => Promise<() => void> } };

export type CanvasPosition = { row: number; column: number; width: number; height: number };
