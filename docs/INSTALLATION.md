# Install Echo Show Dash Builder

## Before you start

- Home Assistant **2026.5 or newer**, with an administrator account. This is the minimum declared for the dashboard plugin.
- The built-in **Marketplace** on Home Assistant 2026.11 and newer. The frontend and backend are separate packages.
- A [TECHO5 Echo Show](https://github.com/HuskerMinion/techo5) connected to ESPHome in Home Assistant if you want to apply a Dash to a device.
- A reachable [DashCast server](https://github.com/HuskerMinion/techo5/blob/main/docs/dashboards.md) and its encryption key for **Streamed** presentation. This mode renders the Home Assistant dashboard and supports custom Lovelace cards.
- Optional Home Assistant camera, light, and sensor entities, plus any custom Lovelace cards you plan to select.

Node.js and npm are only needed for [building from source](DEVELOPER_SETUP.md).

## 1. Install the dashboard frontend

![Where to add the repository, install the plugin, and create the builder dashboard](images/install-steps.svg)

### Marketplace

1. Open **Settings → Marketplace → Custom repositories → Add from link**.
2. Add `https://github.com/icpiot/EchoShowDashBuilderDashboard` and choose **Dashboard**.
3. Open the repository, choose **Install**, and reload Home Assistant when prompted.

## 2. Install the backend integration

1. Return to **Settings → Marketplace → Custom repositories → Add from link**.
2. Add `https://github.com/icpiot/EchoShowDashBuilder` and choose **Integration**.
3. Open the repository, choose **Install**, and reload Home Assistant when prompted.
4. Open **Settings → Devices & services → Add integration**, choose **Echo Dash Builder**, and enter the DashCast IP and key. The key is stored as a protected configuration value.

See the official [Marketplace instructions](https://www.home-assistant.io/integrations/marketplace/) if your installer looks different.

## 3. Create the builder dashboard

Marketplace installs the frontend resource but does not create a Lovelace dashboard automatically. Home Assistant requires this one-time dashboard creation step so you can choose its name and whether it appears in the sidebar.

1. Reload Home Assistant in your desktop browser.
2. Open **Settings → Dashboards → Add dashboard**.
3. Under **Community dashboards**, choose **Echo Show Dash Builder**.
4. Give it a name, enable **Show in sidebar** if you want a shortcut, and create it.
5. Open the new dashboard. You should see **Overview**, **Menus & Content**, **Menu Bar**, **System Setup**, and **Deployment**.

If the strategy is missing, check **Settings → Dashboards → ⋮ → Resources** with Advanced Mode enabled in your Home Assistant profile. The installed `echo-dashboard-card.js` resource should be a **JavaScript module**. Reload the browser after confirming the entry.

## 4. Configure Streamed presentation

1. Open **Settings → Devices & services → Add integration** and search for **Echo Dash Builder**.
2. Enter your DashCast server as `hostname:port` and paste its encryption key into the key field.
3. Open **Deployment** in the builder. Check that **DashCast connection** reports a central server profile.

The store installs the JavaScript dashboard plugin. The separate integration manages the DashCast server profile and sends it to your Echo when you apply a Streamed Dash.

## 5. Build and apply your first Dash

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
