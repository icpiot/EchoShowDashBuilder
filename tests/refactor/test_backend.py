"""Exercise the integration in memory. No HA process, credentials or network."""

import importlib
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace as NS
import unittest
from unittest.mock import AsyncMock, Mock, patch


DOMAIN = "echo_dash_builder"
PATH = "echo-show-dash-builder"
ACTIONS = ["demo_dashboard_server", "select_option", "demo_dashboard_path", "demo_dashboard_show"]


def imports():
    """Only the HA API shape used here. Admin enforcement itself needs a real HA test."""
    modules = {}

    def provide(name, **values):
        module = modules.setdefault(name, ModuleType(name))
        vars(module).update(values)
        if "." in name:
            parent, attr = name.rsplit(".", 1)
            setattr(provide(parent), attr, module)
        return module

    def register(hass, domain, service, handler, schema):
        if domain != DOMAIN or service in hass.admin:
            raise AssertionError("unexpected service registration")
        hass.admin[service] = handler

    provide("voluptuous", Schema=dict, Required=str, Optional=lambda field, **kw: field)
    provide("homeassistant.core", EVENT_HOMEASSISTANT_STARTED="started",
            HomeAssistant=object, ServiceCall=object)
    provide("homeassistant.config_entries", ConfigEntry=object)
    provide("homeassistant.helpers.config_validation", string=str)
    provide("homeassistant.helpers.service", async_register_admin_service=register)
    provide("homeassistant.helpers.entity_platform", AddEntitiesCallback=object)
    provide("homeassistant.components.sensor", SensorEntity=object)
    provide("homeassistant.components.frontend", add_extra_js_url=Mock())
    provide("homeassistant.components.http", StaticPathConfig=lambda *args, **kw: (args, kw))
    provide("homeassistant.components.lovelace", LOVELACE_DATA="lovelace")
    provide("homeassistant.components.lovelace.dashboard", DashboardsCollection=lambda h: h.collection)
    return modules


class IntegrationTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        root = Path(__file__).resolve().parents[2]
        self.enterContext(patch.dict(sys.modules, imports()))
        self.enterContext(patch.object(sys, "path", [str(root), *sys.path]))
        self.impl = importlib.import_module("custom_components.echo_dash_builder")
        sensor = importlib.import_module("custom_components.echo_dash_builder.sensor")
        self.entry = NS(entry_id="mock", data={"address": "fixture.invalid:9555", "key": "synthetic"})
        self.store = NS(async_save=AsyncMock())
        self.collection = NS(async_load=AsyncMock(), async_items=Mock(return_value=[]),
                             async_create_item=AsyncMock())
        self.available = {action: {} for action in ACTIONS if action != "select_option"}
        self.hass = NS(
            admin={}, is_running=False,
            data={"lovelace": NS(dashboards={PATH: self.store})}, collection=self.collection,
            http=NS(async_register_static_paths=AsyncMock()), bus=NS(async_listen_once=Mock()),
            services=NS(async_services=lambda: {"esphome": self.available},
                        has_service=lambda domain, action: action in self.available, async_call=AsyncMock()),
            config_entries=NS(async_entries=lambda domain: [self.entry], async_update_entry=Mock(),
                              async_forward_entry_setups=AsyncMock(), async_unload_platforms=AsyncMock(return_value=True)),
        )
        await self.impl.async_setup(self.hass, {})
        await self.impl.async_setup_entry(self.hass, self.entry)
        self.sensor = sensor.DashCastStatusSensor(self.hass, self.entry)

    def deploy(self):
        return self.hass.admin["deploy_dashcast"](NS(data={
            "device": "room_demo", "dashboard_path": "//sample",
            "dashboard_entity": "select.demo_dashboard",
        }))

    async def test_setup_twice_and_unload(self):
        await self.impl.async_setup(self.hass, {})
        self.assertEqual(set(self.hass.admin), {"configure_dashcast", "replace_dashcast_key",
                                              "deploy_dashcast", "test_dashcast"})
        self.hass.http.async_register_static_paths.assert_not_awaited()
        sys.modules["homeassistant.components.frontend"].add_extra_js_url.assert_not_called()
        self.assertFalse((Path(self.impl.__file__).parent / "frontend" / "echo-dashboard-card.js").exists())
        self.hass.bus.async_listen_once.assert_called_once()
        self.assertTrue(await self.impl.async_unload_entry(self.hass, self.entry))
        self.assertNotIn("mock", self.hass.data[DOMAIN])
        self.assertEqual(len(self.hass.admin), 4)
        await self.impl.async_setup_entry(self.hass, self.entry)
        self.assertEqual(self.sensor.native_value, "configured")

    async def test_first_run_and_existing_builder_write(self):
        await self.impl._ensure_builder_dashboard(self.hass)
        item = self.collection.async_create_item.await_args.args[0]
        self.assertEqual(item["url_path"], PATH)
        self.assertTrue(item["show_in_sidebar"])
        self.collection.async_items.return_value = [item]
        populated = {"strategy": {"saved_profiles": [{"id": "existing"}]}}
        self.store.async_save.side_effect = lambda value: populated.update(value)
        await self.impl._ensure_builder_dashboard(self.hass)
        self.collection.async_create_item.assert_awaited_once()
        # Existing F1 behavior. This is evidence of a risk, not a desired migration.
        self.assertNotIn("saved_profiles", populated["strategy"])
        self.assertFalse(populated["strategy"]["echo_managed"])

    async def test_preflight_fails_before_any_external_action(self):
        del self.available["demo_dashboard_show"]
        with self.assertRaisesRegex(ValueError, "Missing ESPHome action"):
            await self.deploy()
        self.hass.services.async_call.assert_not_awaited()
        self.assertEqual(self.sensor.native_value, "configured")

    async def test_deploy_success_and_redaction(self):
        await self.deploy()
        calls = self.hass.services.async_call.await_args_list
        self.assertEqual([call.args[1] for call in calls], ACTIONS)
        self.assertTrue(all(call.kwargs == {"blocking": True} for call in calls))
        self.assertEqual(calls[1].args[2]["option"], "Streamed")
        self.assertEqual(calls[2].args[2], {"path": "/sample"})
        self.assertEqual(self.sensor.native_value, "configuration_sent")
        self.assertNotIn(self.entry.data["key"], str(self.sensor.extra_state_attributes))

    async def test_deploy_failure_at_each_service(self):
        service = self.hass.services.async_call
        for index, action in enumerate(ACTIONS):
            with self.subTest(action=action):
                service.reset_mock()
                service.side_effect = [None] * index + [RuntimeError("fixture failure")]
                with self.assertRaisesRegex(RuntimeError, "fixture failure"):
                    await self.deploy()
                self.assertEqual(service.await_count, index + 1)
                self.assertEqual(self.sensor.native_value, "failed")
                self.assertEqual(self.sensor.extra_state_attributes["last_deploy_error"], "fixture failure")

    async def test_configure_rotation_and_tcp_test(self):
        admin = self.hass.admin
        with self.assertRaises(ValueError):
            await admin["replace_dashcast_key"](NS(data={"key": " "}))
        await admin["configure_dashcast"](NS(data={"address": "fixture.invalid:9555", "key": " fake "}))
        await admin["replace_dashcast_key"](NS(data={"key": " rotated "}))
        updates = self.hass.config_entries.async_update_entry.call_args_list
        self.assertEqual([c.kwargs["data"]["key"] for c in updates], ["fake", "rotated"])
        with patch("asyncio.open_connection", new_callable=AsyncMock) as connection:
            writer = NS(close=Mock(), wait_closed=AsyncMock())
            connection.return_value = (None, writer)
            await admin["test_dashcast"](NS(data={}))
            writer.wait_closed.assert_awaited_once()
            self.assertEqual(self.sensor.extra_state_attributes["last_test"], "tcp_reachable")
            connection.side_effect = TimeoutError()
            with self.assertRaisesRegex(ValueError, "unreachable"):
                await admin["test_dashcast"](NS(data={}))
            self.assertEqual(self.sensor.extra_state_attributes["last_test"], "unreachable")


if __name__ == "__main__":
    unittest.main()
