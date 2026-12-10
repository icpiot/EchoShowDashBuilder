from __future__ import annotations
from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from .const import DOMAIN, CONF_ADDRESS, CONF_KEY


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    async_add_entities([DashCastStatusSensor(hass, entry)])


class DashCastStatusSensor(SensorEntity):
    _attr_name = "DashCast deployment status"
    _attr_icon = "mdi:cast-connected"

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        # Keep the component-owned entity ID stable across reinstallations.
        # This avoids colliding with the old generic sensor entity.
        self._attr_entity_id = "sensor.echo_dash_builder_status"
        self._attr_unique_id = f"{entry.entry_id}_status"

    @property
    def native_value(self):
        runtime = self.hass.data.get(DOMAIN, {}).get(self.entry.entry_id, {})
        # The integration stores the ConfigEntry itself in hass.data. Runtime
        # deployment metadata is optional and is kept separately when present.
        metadata = runtime if isinstance(runtime, dict) else {}
        return metadata.get("last_deploy", {}).get("stage", "configured" if self.entry.data.get(CONF_ADDRESS) and self.entry.data.get(CONF_KEY) else "not_configured")

    @property
    def extra_state_attributes(self):
        runtime = self.hass.data.get(DOMAIN, {}).get(self.entry.entry_id, {})
        metadata = runtime if isinstance(runtime, dict) else {}
        last_deploy = metadata.get("last_deploy", {})
        return {
            "credential_configured": bool(self.entry.data.get(CONF_KEY)),
            "server_address": self.entry.data.get(CONF_ADDRESS),
            "last_test": metadata.get("last_test"),
            "last_deploy_device": last_deploy.get("device"),
            "last_deploy_error": last_deploy.get("error"),
        }
