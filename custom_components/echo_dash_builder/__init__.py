"""Secure server-side DashCast configuration and deployment services."""
from __future__ import annotations
import asyncio
import json
import logging
from pathlib import Path

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import EVENT_HOMEASSISTANT_STARTED, HomeAssistant, ServiceCall
import voluptuous as vol
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.components.lovelace import LOVELACE_DATA
from homeassistant.components.lovelace.const import ConfigNotFound
from homeassistant.components.lovelace.dashboard import DashboardsCollection

from .const import *

_LOGGER = logging.getLogger(__name__)

PLATFORMS: list[str] = ["sensor"]


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    hass.data.setdefault(DOMAIN, {})
    # Marketplace owns the dashboard resource. A second script can register an older editor first.
    if not hass.data[DOMAIN].get("services_registered"):
        async def configure(call: ServiceCall) -> None:
            entry = _entry_for_profile(hass, call.data.get(ATTR_PROFILE))
            if entry is None:
                raise ValueError("DashCast profile is not configured")
            address = _clean_address(call.data[ATTR_ADDRESS])
            key = str(call.data[ATTR_KEY]).strip()
            if not key:
                raise ValueError("DashCast encryption key is required")
            hass.config_entries.async_update_entry(entry, data={**entry.data, ATTR_ADDRESS: address, ATTR_KEY: key})

        async def replace_key(call: ServiceCall) -> None:
            entry = _entry_for_profile(hass, call.data.get(ATTR_PROFILE))
            if entry is None:
                raise ValueError("DashCast profile is not configured")
            key = str(call.data[ATTR_KEY]).strip()
            if not key:
                raise ValueError("DashCast encryption key is required")
            hass.config_entries.async_update_entry(entry, data={**entry.data, ATTR_KEY: key})

        async def test(call: ServiceCall) -> None:
            entry = _entry_for_profile(hass, call.data.get(ATTR_PROFILE))
            profile = dict(entry.data) if entry else {}
            if not profile.get(ATTR_ADDRESS) or not profile.get(ATTR_KEY):
                raise ValueError("DashCast server is not configured")
            host, port = _split_address(profile[ATTR_ADDRESS])
            try:
                reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=5)
                writer.close()
                await writer.wait_closed()
            except Exception as err:
                if entry:
                    hass.data[DOMAIN].setdefault(entry.entry_id, {})["last_test"] = "unreachable"
                raise ValueError(f"DashCast server is unreachable: {err}") from err
            if entry:
                hass.data[DOMAIN].setdefault(entry.entry_id, {})["last_test"] = "tcp_reachable"

        async def deploy(call: ServiceCall) -> None:
            entry = _entry_for_profile(hass, call.data.get(ATTR_PROFILE))
            if entry is None:
                raise ValueError("DashCast profile is not configured")
            profile = dict(entry.data)
            device = str(call.data[ATTR_DEVICE]).strip()
            metadata = hass.data[DOMAIN].setdefault(entry.entry_id, {})
            if not profile.get(ATTR_ADDRESS) or not profile.get(ATTR_KEY):
                raise ValueError("DashCast server is not configured")
            action_prefix = _esphome_prefix(hass, device)
            server_action = f"{action_prefix}_dashboard_server"
            path_action = f"{action_prefix}_dashboard_path"
            show_action = f"{action_prefix}_dashboard_show"
            for action in (server_action, path_action, show_action):
                if not hass.services.has_service("esphome", action):
                    raise ValueError(f"Missing ESPHome action: esphome.{action}")
            try:
                await hass.services.async_call("esphome", server_action, {"address": profile[ATTR_ADDRESS], "key": profile[ATTR_KEY]}, blocking=True)
                dashboard_entity = call.data.get("dashboard_entity")
                if dashboard_entity:
                    await hass.services.async_call("select", "select_option", {"entity_id": dashboard_entity, "option": "Streamed"}, blocking=True)
                await hass.services.async_call("esphome", path_action, {"path": "/" + str(call.data[ATTR_DASHBOARD_PATH]).lstrip("/")}, blocking=True)
                await hass.services.async_call("esphome", show_action, {}, blocking=True)
            except Exception as err:
                metadata["last_deploy"] = {"device": device, "stage": "failed", "error": str(err)}
                raise
            metadata["last_deploy"] = {"device": device, "stage": "configuration_sent"}

        async_register_admin_service(hass, DOMAIN, SERVICE_CONFIGURE, configure, vol.Schema({vol.Required(ATTR_ADDRESS): cv.string, vol.Required(ATTR_KEY): cv.string, vol.Optional(ATTR_PROFILE): cv.string}))
        async_register_admin_service(hass, DOMAIN, SERVICE_REPLACE_KEY, replace_key, vol.Schema({vol.Required(ATTR_KEY): cv.string, vol.Optional(ATTR_PROFILE): cv.string}))
        async_register_admin_service(hass, DOMAIN, SERVICE_TEST, test, vol.Schema({vol.Optional(ATTR_PROFILE): cv.string}))
        async_register_admin_service(hass, DOMAIN, SERVICE_DEPLOY, deploy, vol.Schema({vol.Required(ATTR_DEVICE): cv.string, vol.Required(ATTR_DASHBOARD_PATH): cv.string, vol.Optional(ATTR_MODE, default="Streamed"): cv.string, vol.Optional("dashboard_entity"): cv.string, vol.Optional(ATTR_PROFILE): cv.string}))
        hass.data[DOMAIN]["services_registered"] = True
    # Create the builder dashboard the first time the integration is loaded.
    # This keeps a new install out of the generic blank-dashboard flow: users
    # get the same full-page builder entry that existing installations use.
    if not hass.data[DOMAIN].get("builder_dashboard_listener"):
        async def create_builder_on_start(_event: object) -> None:
            await _ensure_builder_dashboard(hass)
        hass.data[DOMAIN]["builder_dashboard_listener"] = hass.bus.async_listen_once(
            EVENT_HOMEASSISTANT_STARTED, create_builder_on_start
        )
        if hass.is_running:
            hass.data[DOMAIN]["builder_dashboard_task"] = hass.async_create_task(
                _ensure_builder_dashboard(hass)
            )
    return True


async def _ensure_builder_dashboard(hass: HomeAssistant) -> None:
    """Create and seed the user-facing builder dashboard once."""
    # Lovelace also reports ConfigNotFound in recovery mode, even for saved Dashes.
    if hass.config.recovery_mode:
        return
    for attempt in range(5):
        try:
            lovelace = hass.data.get(LOVELACE_DATA)
            if lovelace is None:
                raise RuntimeError("Lovelace is not ready")
            collection = DashboardsCollection(hass)
            await collection.async_load()
            item = next(
                (entry for entry in collection.async_items()
                 if str(entry.get("url_path")) == "echo-show-dash-builder"),
                None,
            )
            if item is None:
                await collection.async_create_item({
                    "allow_single_word": True,
                    "icon": "mdi:view-dashboard",
                    "title": "Echo Show Dash Builder",
                    "url_path": "echo-show-dash-builder",
                    "show_in_sidebar": True,
                    "require_admin": False,
                })
            store = lovelace.dashboards.get("echo-show-dash-builder")
            if store is None:
                raise RuntimeError("Builder dashboard store was not created")
            # Registration and dashboard storage can become available on different
            # starts. Only an explicitly missing configuration needs a seed.
            try:
                await store.async_load(force=False)
            except ConfigNotFound:
                # A restored storage file can be present before the dashboard
                # store is first opened.  Load the explicit one-time restore
                # handoff through HA's store instead of seeding over it.
                restore_path = Path(hass.config.path(".storage", "lovelace.echo_show_dash_builder.restore"))
                restored = None
                if restore_path.is_file():
                    try:
                        raw = json.loads(restore_path.read_text(encoding="utf-8"))
                        restored = raw.get("data", {}).get("config")
                        if isinstance(restored, dict) and isinstance(restored.get("strategy"), dict):
                            await store.async_save(restored)
                            restore_path.unlink()
                    except (OSError, ValueError, TypeError) as err:
                        _LOGGER.warning("Unable to load Dash Builder restore handoff: %s", err)
                        restored = None
                if restored is None:
                    await store.async_save({
                        "strategy": {
                            "type": "custom:echo-show",
                            "title": "Echo Show Dash Builder",
                            "echo_managed": False,
                        }
                    })
            state = hass.data.setdefault(DOMAIN, {})
            state.pop("builder_dashboard_error", None)
            state["builder_dashboard_ready"] = True
            return
        except Exception as err:  # pragma: no cover - HA version-dependent startup
            hass.data.setdefault(DOMAIN, {})["builder_dashboard_error"] = str(err)
            _LOGGER.warning("Unable to create Echo Show Dash Builder dashboard (attempt %s): %s", attempt + 1, err)
            if attempt < 4:
                await asyncio.sleep(2)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = {"entry": entry}
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


def _profile(hass: HomeAssistant, profile_id: str | None) -> dict:
    entries = hass.config_entries.async_entries(DOMAIN)
    entry = next((item for item in entries if not profile_id or item.entry_id == profile_id), None)
    return dict(entry.data) if entry else {}


def _entry_for_profile(hass: HomeAssistant, profile_id: str | None) -> ConfigEntry | None:
    entries = hass.config_entries.async_entries(DOMAIN)
    return next((item for item in entries if not profile_id or item.entry_id == profile_id), None)


def _clean_address(address: str) -> str:
    value = str(address).strip()
    if value.startswith(("http://", "https://")):
        raise ValueError("DashCast address must be host:port, without a protocol")
    if ":" not in value:
        raise ValueError("DashCast address must be host:port")
    return value


def _split_address(address: str) -> tuple[str, int]:
    value = _clean_address(address)
    if value.startswith("["):
        host, _, port = value[1:].partition("]:")
    else:
        host, _, port = value.rpartition(":")
    if not host or not port.isdigit() or not 1 <= int(port) <= 65535:
        raise ValueError("DashCast address must be host:port")
    return host, int(port)


def _esphome_prefix(hass: HomeAssistant, device: str) -> str:
    """Resolve the ESPHome node prefix, allowing HA entity and node names to differ."""
    services = hass.services.async_services().get("esphome", {})
    exact = f"{device}_dashboard_server"
    if exact in services:
        return device
    matches = []
    for name in services:
        if not name.endswith("_dashboard_server"):
            continue
        prefix = name[:-len("_dashboard_server")]
        if device.endswith(f"_{prefix}"):
            matches.append(prefix)
    if len(matches) == 1:
        return matches[0]
    return device
