# Echo Show Dash Builder

## Why it was built

This project began with cameras. Existing Home Assistant camera cards did not work reliably on our Echo Show: feeds had connection problems, and the camera wall was difficult to use on its small screen. We wanted a camera view designed for the Echo, where we could choose the feeds, control their size and refresh, and tap a tile to open the Echo's native camera viewer.

That camera view grew into a dashboard builder. A single, editable **Echo Show Dash Builder** holds named Dash setups. You can put cameras, lights, temperatures, and existing Lovelace cards into menus, add controls to the top bar, and choose whether content fits the screen or scrolls below the menu. Save a setup in the builder, then apply it to a selected Echo. Applying it creates or replaces that Echo's dashboard; the builder remains available for later changes.

![Echo Show Dash Builder workflow](docs/images/builder-flow.svg)

Screenshots and diagrams in this repository are sanitized for publication. Camera footage is not required to install the builder and is intentionally excluded from the installation walkthrough.

## How it works

1. Open the builder on a computer and create or select a named Dash.
2. Choose its menus, camera feeds, controls, and screen layout. Save the setup for later use.
3. Select an Echo and apply the Dash. Changes to a saved setup reach the Echo only when you apply it again.

For the controls and illustrated steps, see the [user guide](docs/USER_GUIDE.md) and the [step-by-step installation guide](docs/INSTALLATION.md).

## What you need

- **Home Assistant 2026.11 or newer** for the built-in Marketplace instructions. Install the frontend Dashboard package and backend Integration separately.
- **A TECHO5 Echo Show connected to Home Assistant** to assign a Dash to a device and open its native camera viewer from a camera tile. Camera menus also need camera entities available in Home Assistant.
- **DashCast for Streamed presentation.** It renders the Home Assistant dashboard for the Echo, including custom Lovelace cards. TECHO5's Drawn presentation does not render this project's custom cards as designed. See [TECHO5's dashboard guide](https://github.com/HuskerMinion/techo5/blob/main/docs/dashboards.md).
- **Any optional custom Lovelace cards** you select in the builder must already be installed and working in Home Assistant.

### Dependency checklist

The builder has two installable parts and both are required: the **Echo Show Dash Builder Dashboard** (the frontend strategy/card) and the **Echo Show Dash Builder** (the backend integration). The backend integration needs an administrator account during setup so it can register its services and create the builder dashboard. A TECHO5 Echo and ESPHome entities are only required when you want to apply a Dash to an Echo; editing and previewing a Dash works without a device. The setup form requires a DashCast address and encryption key. See [where to find the key](docs/INSTALLATION.md#find-your-dashcast-key). Camera, light, temperature, sensor, or custom-card entities are optional and only needed for the content you choose.

Node.js and the packages in `package.json` are needed only by a developer building the JavaScript from source. They are not runtime dependencies on the Echo.

## Install

Install **Echo Show Dash Builder Dashboard** as a Dashboard package, then install **Echo Show Dash Builder** as an Integration. The [installation guide](docs/INSTALLATION.md) covers Marketplace, first launch, and Streamed deployment. The [developer setup](docs/DEVELOPER_SETUP.md) covers source builds.

After installation, the integration automatically creates the **Echo Show Dash Builder** dashboard and adds it to the sidebar. Open it directly from the sidebar; if it is not present, restart Home Assistant once so the integration can finish creating it.

If the dashboard is still missing after the restart, reload the browser and check **Settings → Dashboards → Resources** for the installed JavaScript module. The resource should be supplied by Marketplace; do not add a second manual `/local/` copy.

## Frigate event playback

The Frigate Events card uses Frigate's native export API and resizes clips to
the selected Echo profile: **Show 8: 1280×800** or **Show 5: 960×480**. The
source recording is not changed. Echo's native player does not provide zoom or
pan controls; that would require a separate browser-based viewer.
