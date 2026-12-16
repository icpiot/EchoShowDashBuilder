from __future__ import annotations
import voluptuous as vol
from homeassistant import config_entries
from homeassistant.helpers import selector
from .const import DOMAIN, CONF_NAME, DEFAULT_NAME, CONF_ADDRESS, CONF_KEY


class EchoDashBuilderConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        if user_input is not None:
            address = user_input[CONF_ADDRESS].strip()
            if address.startswith(("http://", "https://")) or ":" not in address:
                return self.async_show_form(step_id="user", errors={CONF_ADDRESS: "invalid_address"}, data_schema=_schema(user_input))
            return self.async_create_entry(title=user_input[CONF_NAME], data={CONF_NAME: user_input[CONF_NAME], CONF_ADDRESS: address, CONF_KEY: user_input[CONF_KEY]})
        return self.async_show_form(step_id="user", data_schema=_schema())

    @staticmethod
    def async_get_options_flow(config_entry):
        return EchoDashBuilderOptionsFlow()


def _schema(values=None):
    values = values or {}
    return vol.Schema({
        vol.Required(CONF_NAME, default=values.get(CONF_NAME, DEFAULT_NAME)): str,
        vol.Required(CONF_ADDRESS, default=values.get(CONF_ADDRESS, "")): str,
        vol.Required(CONF_KEY, default=""): selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
        ),
    })


class EchoDashBuilderOptionsFlow(config_entries.OptionsFlow):
    async def async_step_init(self, user_input=None):
        entry = self.config_entry
        if user_input is not None:
            address = user_input[CONF_ADDRESS].strip()
            if address.startswith(("http://", "https://")) or ":" not in address:
                return self.async_show_form(step_id="init", errors={CONF_ADDRESS: "invalid_address"}, data_schema=_schema({**entry.data, **user_input}))
            data = {**entry.data, CONF_NAME: user_input[CONF_NAME], CONF_ADDRESS: address}
            if user_input[CONF_KEY].strip():
                data[CONF_KEY] = user_input[CONF_KEY].strip()
            self.hass.config_entries.async_update_entry(entry, data=data)
            return self.async_create_entry(title="", data={})
        return self.async_show_form(step_id="init", data_schema=vol.Schema({
            vol.Required(CONF_NAME, default=entry.data.get(CONF_NAME, DEFAULT_NAME)): str,
            vol.Required(CONF_ADDRESS, default=entry.data.get(CONF_ADDRESS, "")): str,
            vol.Optional(CONF_KEY, description={"suggested_value": ""}): selector.TextSelector(
                selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
            ),
        }))
