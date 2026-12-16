# Install Echo Show Dash Builder

## Before you start

- Home Assistant **2026.5 or newer**, with an administrator account. This is the minimum declared for the dashboard plugin.
- The built-in **Marketplace** on Home Assistant 2026.11 and newer. The frontend and backend are separate packages.
- A [TECHO5 Echo Show](https://github.com/HuskerMinion/techo5) connected to ESPHome in Home Assistant if you want to apply a Dash to a device.
- A reachable [DashCast server](https://github.com/HuskerMinion/techo5/blob/main/docs/dashboards.md) and its encryption key for **Streamed** presentation. This mode renders the Home Assistant dashboard and supports custom Lovelace cards.
- Optional Home Assistant camera, light, and sensor entities, plus any custom Lovelace cards you plan to select.

Node.js and npm are only needed for [building from source](DEVELOPER_SETUP.md).

## Two installation parts
To use this dash builder requires two installation parts
- 1: The actual dashboard builder - dashboard
- 2: The Dashcast server settings in HA - integration
  

## 1. Install the dashboard frontend first

![Where to add the repository, install the plugin, and create the builder dashboard](images/install-steps.svg)

### Marketplace

1. Open **Settings → Marketplace → Custom repositories → Add from link**.
2. Add the repository URL: `https://github.com/icpiot/EchoShowDashBuilderDashboard`
3. Open **Dashboard**.
4. Open **+ Add Dashboard**.
5. Open the repository, choose **Install**, and reload Home Assistant when prompted.
6. Enter a **Title** for the dashboard
7. Choose and **Icon**
8. Click **Create**

Do not install a second copy from `/config/www`. The Marketplace package adds and updates the dashboard resource for you.

## 2. Install the backend integration

1. Return to **Settings → Marketplace → Custom repositories → Add from link**.
2. Add the repository URL: `https://github.com/icpiot/EchoShowDashBuilder` and choose **Integration**.
3. Open the repository, choose **Install**, and reload Home Assistant when prompted.
Do not open **Add integration** yet. The integration cannot be configured until both Marketplace packages are installed.

See the official [Marketplace instructions](https://www.home-assistant.io/integrations/marketplace/) if your installer looks different.

## 3. Configure the backend integration

1. Open **Settings → Devices & services → Add integration**.
2. Choose **Echo Dash Builder** and enter the DashCast IP and key. The key is stored as a protected configuration value.

## 4. Create the builder dashboard

The integration automatically creates the **Echo Show Dash Builder** dashboard and adds it to the sidebar after the first Home Assistant restart. No manual Lovelace dashboard creation is required. If the sidebar entry is not present after restarting, reload the browser and check the Dashboards page for the user-created **Echo Show Dash Builder** entry.

1. Reload Home Assistant in your desktop browser.
2. Open **Echo Show Dash Builder** from the Home Assistant sidebar.
3. You should see **Overview**, **Menus & Content**, **Menu Bar**, **System Setup**, and **Deployment**.

The first load should show an empty or named Dash library. This is expected: the integration creates the builder dashboard, but it does not invent a Dash or select an Echo for you.

If the strategy is missing, check **Settings → Dashboards → ⋮ → Resources** with Advanced Mode enabled in your Home Assistant profile. The installed `echo-dashboard-card.js` resource should be a **JavaScript module**. Reload the browser after confirming the entry.

## 5. Configure Streamed presentation

1. Open **Settings → Devices & services → Add integration** and search for **Echo Dash Builder**.
2. Enter your DashCast server as `hostname:port` and paste its encryption key into the key field.
3. Open **Deployment** in the builder. Check that **DashCast connection** reports a central server profile.

The store installs the JavaScript dashboard plugin. The separate integration manages the DashCast server profile and sends it to your Echo when you apply a Streamed Dash.

## 6. Build and apply your first Dash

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

After an update, verify the Dashboard package and Integration versions come from the same release. If the sidebar entry or DashCast profile is missing, confirm the integration is loaded under **Settings → Devices & services**, then restart Home Assistant once and reload the browser.
