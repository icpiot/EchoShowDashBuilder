export function echoCallDevices(services: Record<string, unknown> = {}) {
  return Object.entries(services).flatMap(([service, definition]) => {
    const suffix = "_intercom_call";
    if (!service.endsWith(suffix)) return [];
    const id = service.slice(0, -suffix.length);
    const description = (definition as { description?: string } | null)?.description;
    const name = description?.match(/of the node ([\w-]+)\.?$/i)?.[1] || id.replace(/_/g, "-");
    return [{ id, name, service }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}
