# Install Echo Show Dash Builder

## Before you start

- Home Assistant **2026.5 or newer**, with an administrator account. This is the minimum declared for the dashboard plugin.
- **HACS** on Home Assistant 2026.5 through 2026.10, or the built-in **Marketplace** on 2026.11 and newer. Use one installer.
- A [TECHO5 Echo Show](https://github.com/HuskerMinion/techo5) connected to ESPHome in Home Assistant if you want to apply a Dash to a device.
- A reachable [DashCast server](https://github.com/HuskerMinion/techo5/blob/main/docs/dashboards.md) and its encryption key for **Streamed** presentation. This mode renders the Home Assistant dashboard and supports custom Lovelace cards.
- Optional Home Assistant camera, light, and sensor entities, plus any custom Lovelace cards you plan to select.

Node.js and npm are only needed for [building from source](DEVELOPER_SETUP.md).

## 1. Install the dashboard plugin

![Where to add the repository, install the plugin, and create the builder dashboard](images/install-steps.svg)

### Marketplace

1. Open **Settings → Marketplace** and connect GitHub when prompted for custom repositories.
2. Open **Custom repositories**, then add `https://github.com/icpiot/EchoShowDashBuilder` as a **Dashboard** repository.
3. Open **Echo Show Dash Builder**, choose the latest stable release, and install it.

### HACS

1. Open **HACS** and choose **⋮ → Custom repositories**.
2. Enter `https://github.com/icpiot/EchoShowDashBuilder`, select **Dashboard**, and add it.
3. Open the repository in HACS, choose **Download**, and select the latest stable release.

See the official [Marketplace instructions](https://www.home-assistant.io/integrations/marketplace/) or [HACS custom repository instructions](https://www.hacs.dev/docs/faq/custom_repositories/) if your installer looks different.

## 2. Create the builder dashboard

1. Reload Home Assistant in your desktop browser.
2. Open **Settings → Dashboards → Add dashboard**.
3. Under **Community dashboards**, choose **Echo Show Dash Builder**.
4. Give it a name, enable **Show in sidebar** if you want a shortcut, and create it.
5. Open the new dashboard. You should see **Overview**, **Menus & Content**, **Menu Bar**, **System Setup**, and **Deployment**.

If the strategy is missing, check **Settings → Dashboards → ⋮ → Resources** with Advanced Mode enabled in your Home Assistant profile. The installed `echo-dashboard-card.js` resource should be a **JavaScript module**. Reload the browser after confirming the entry.

## 3. Configure Streamed presentation

1. Download the source ZIP for the same tag from [GitHub Releases](https://github.com/icpiot/EchoShowDashBuilder/releases).
2. Copy the archive's `custom_components/echo_dash_builder` folder into the `custom_components` folder beside your Home Assistant `configuration.yaml`. Check that `custom_components/echo_dash_builder/manifest.json` is in place.
3. Restart your Home Assistant instance so it can discover the integration.
4. Open **Settings → Devices & services → Add integration** and search for **Echo Dash Builder**.
5. Enter your DashCast server as `hostname:port` and paste its encryption key into the key field.
6. Open **Deployment** in the builder. Check that **DashCast connection** reports a central server profile.

The store installs the JavaScript dashboard plugin. The separate integration manages the DashCast server profile and sends it to your Echo when you apply a Streamed Dash.

## 4. Build and apply your first Dash

![Build, preview, save and apply a Dash](images/builder-flow.svg)

1. Open **Overview → New Dash** and give the Dash a name.
2. Under **Menus & Content**, add a menu and pick its tiles. Use the **Menu layout** preview to arrange them.
3. Under **Menu Bar**, add any controls you want and use **Save Draft**.
4. Under **Deployment**, select your Echo and choose **Streamed** if you set up DashCast.
5. Choose **Apply Dash to Echo** and confirm the device name.
6. Check the physical Echo for the new menu and try opening it. Reapply the Dash after later changes.

The [user guide](USER_GUIDE.md) covers camera settings, saved cards, menu-bar controls, and troubleshooting.

## Updates

Update the dashboard plugin through your installer and reload the browser. If release notes mention an integration update, replace the integration folder with the one from the same release tag and restart your Home Assistant instance. Reopen the builder and reapply the Dash if the Echo needs to load the update.
