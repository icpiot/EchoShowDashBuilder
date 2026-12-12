type RegisteredDevice = { name?: string | null };

const nodeIdFor = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 63).replace(/_$/, "");

export function matchesEchoCallNode(name: unknown, nodeId: string) {
  return typeof name === "string" && nodeIdFor(name) === nodeId;
}

export function echoCallAvailability(states: Record<string, { state?: string }>, nodeId: string) {
  const read = (domain: string, suffix: string) => {
    const exact = states[`${domain}.${nodeId}_${suffix}`];
    if (exact) return exact.state;
    // Home Assistant may prepend the room to the ESPHome device name.
    const matches = Object.keys(states).filter((key) =>
      key.startsWith(`${domain}.`) && key.endsWith(`_${nodeId}_${suffix}`));
    return matches.length === 1 ? states[matches[0]].state : undefined;
  };
  const dnd = read("switch", "intercom_do_not_disturb");
  if (dnd === "on") return { blocked: true, label: "Do Not Disturb is on" };
  if (dnd === "unavailable") return { blocked: true, label: "Echo unavailable" };
  if (read("binary_sensor", "lens_cover") === "off") return { blocked: false, label: "Camera cover closed" };
  return { blocked: false, label: "" };
}

export function echoCallDevices(services: Record<string, unknown> = {}, registry: RegisteredDevice[] = []) {
  return Object.keys(services).flatMap((service) => {
    const suffix = "_intercom_call";
    if (!service.endsWith(suffix)) return [];
    const id = service.slice(0, -suffix.length);
    const registeredName = registry.find((device) => device.name && nodeIdFor(device.name) === id)?.name;
    const name = registeredName || id.replace(/_/g, " ");
    return [{ id, name, service }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}
