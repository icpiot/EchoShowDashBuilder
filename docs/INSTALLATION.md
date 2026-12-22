# Install Echo Show Dash Builder

## Before you start

Use an administrator account on Home Assistant **2026.11 or newer** for this Marketplace walkthrough. Have your DashCast server address and encryption key ready. Marketplace may ask you to connect GitHub when adding a repository by link.

You can open the builder without an Echo. To apply a Dash, connect a [TECHO5 Echo Show](https://github.com/HuskerMinion/techo5) through ESPHome. For Streamed presentation, see the [DashCast setup guide](https://github.com/HuskerMinion/techo5/blob/main/docs/dashboards.md).

### Find your DashCast key

If you followed the [DashCast Docker Compose instructions](https://github.com/HuskerMinion/techo5/blob/main/dashcast/README.md), open the folder containing `docker-compose.yml` on the DashCast server. Show hidden files and open `.env`. Copy only the value after `DASHCAST_KEY=`. Leave `HA_TOKEN` alone. If someone else manages the server, ask them for the shared key privately.

For a new server, choose a random key of at least 16 characters when setting up DashCast. Use that same value in the builder. Keep it out of screenshots, Git and support messages.

## 1. Install the dashboard frontend

1. Open **Settings → Marketplace → Add from link**.
2. Paste `https://github.com/icpiot/EchoShowDashBuilderDashboard` and select **Add**. If prompted for a type, choose **Dashboard** and select **Add** again.
3. In **Marketplace → Browse**, search for **Echo Show**. Open **Echo Show Dash Builder Dashboard** by **icpiot**. Check that the type is **Dashboard**.
4. Select **Install**, review the version and warning, then select **Install** again.
5. Reload the browser when prompted.

Adding the link lists the package in Marketplace. Installing it registers the JavaScript resource. Skip **Settings → Dashboards → Add dashboard**. The integration creates the sidebar dashboard for you.

## 2. Install the integration

1. Return to **Settings → Marketplace → Add from link**.
2. Paste `https://github.com/icpiot/EchoShowDashBuilder` and select **Add**. If prompted for a type, choose **Integration** and select **Add** again.
3. Open **Echo Show Dash Builder** (without the trailing “Dashboard”) in **Marketplace → Browse**. Check the author **icpiot** and type **Integration**.
4. Select **Install**, review the version and confirm **Install**.

## 3. Configure DashCast once

If setup opens automatically, continue there. Otherwise go to **Settings → Devices & services → Add integration** and search for **Echo Dash Builder**.

1. Enter a **Profile name**.
2. Enter the **Server address** as `hostname:port` or `IP:port` without `http://` or `https://`.
3. Enter the **DashCast encryption key** and select **Submit**. Finish setup. Under **Settings → Devices & services → Echo Dash Builder**, check that your profile appears under **Integration entries**.

## 4. Open the builder

If **Echo Show Dash Builder** is missing from the sidebar, go to **Settings → System** and select the power button at the top right. Choose **Restart Home Assistant → Restart** when it is safe to interrupt running automations. Wait for Home Assistant to reconnect, reload the browser and open **Echo Show Dash Builder** from the sidebar.

The first load should show an empty or named Dash library. This is expected: the integration creates the builder dashboard, but it does not invent a Dash or select an Echo for you.

If the strategy is missing, check **Settings → Dashboards → ⋮ → Resources** with Advanced Mode enabled in your Home Assistant profile. The installed `echo-dashboard-card.js` resource should be a **JavaScript module**. Reload the browser after confirming the entry.

## 5. Check the DashCast profile

Open **Deployment** and check the DashCast profile. A saved profile alone does not confirm the server is reachable.

## 6. Build and apply your first Dash

![Build, preview, save and apply a Dash](images/builder-flow.svg)

1. Open **Overview → New Dash** and give the Dash a name.
2. Under **Menus & Content**, add a menu and pick its tiles. Use the **Menu layout** preview to arrange them.
3. Under **Menu Bar**, add any controls you want and use **Save Draft**.
4. Under **Deployment**, select your Echo and choose **Streamed** if you set up DashCast.
5. Choose **Apply Dash to Echo** and confirm the device name.
6. Check the physical Echo for the new menu and try opening it. Reapply the Dash after later changes.

The [user guide](USER_GUIDE.md) covers camera settings, saved cards, menu-bar controls, and troubleshooting.

### Frigate event playback

If you add the Frigate Events card, playback uses Frigate's native export API.
The builder applies the target device size automatically: **Echo Show 8 uses
1280×800** and **Echo Show 5 uses 960×480**. The source recording is left
unchanged. After selecting an event, wait for the export to finish before the
Echo player opens it. The Echo native player supports normal playback only; it
does not provide zoom or pan across the clip.

## Updates

Use **Settings → Updates** to update the Marketplace packages. Reload the browser after a dashboard update and restart Home Assistant after an integration update.
