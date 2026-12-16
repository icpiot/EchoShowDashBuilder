# Echo Show Dash Builder — user guide

The **Echo Show Dash Builder** is the editable master dashboard. It stores named Dash setups. Applying one creates a dashboard for the selected Echo; editing the saved setup later does not change that Echo until you apply it again.

Before starting, complete the [installation guide](INSTALLATION.md). The builder has two separate Marketplace packages: install the dashboard frontend and backend integration first, then configure the integration from Home Assistant. The steps below assume that installation is complete.

![Choose a Dash, configure it, save it, and apply it](images/builder-flow.svg)

The illustrations use fictional names and synthetic camera tiles.

## 1. Choose or create a Dash

1. Open Home Assistant on a computer and select **Echo Show Dash Builder**.
2. Under **Dash Library**, choose a saved **Dash name** to load its settings.
3. Press **Add Dash** for a blank setup, or **Copy Dash** to start with the selected Dash's settings. Give it a unique name when prompted. Names are permanent keys; make a copy if you need a different name.
4. **Delete Dash** removes a saved setup from the library. Use it only when you no longer want to edit or apply that setup.

A saved Dash is a set of builder settings. It does not create a separate Home Assistant dashboard until applied to an Echo.

## 2. Set up menus

Open **Menus & Content**. Press **Add menu** for another top-bar button. Expand a menu with its down arrow. **Menu settings** controls the button. **Dash contents** controls the tiles it opens.

The editor is split into two live sections: **Menu settings** controls the top-bar button, while **Dash contents** controls the tiles shown by that menu. The exact fields vary with the selected action and content type; use the live builder as the source of truth rather than relying on a static mock-up.

1. Set **Menu name** and optionally choose an icon and a state entity for a changing icon. Arrange the menu buttons under **Menu Bar**.
2. Set **Action** to **Show this menu** for local content or **Navigate to Dashboard** to open another local Home Assistant view. Choose the destination from the list.
3. For a content menu, set **Content below menu** to **Fit to remaining area** to scale into the screen below the fixed bar, or **Scrollable below menu** to keep the chosen content size and scroll that area.
4. Use **Entity area filter** to narrow the camera, light, and temperature lists. Saved cards remain available in the separate **Cards** picker.

### Cameras

Expand **Cameras** and tick the feeds to show. In the **Menu layout** preview, drag a tile by its move handle into a free position and resize it using its corner. The cog opens camera settings, including framing and camera actions. **System Setup → Camera and detection defaults** controls shared defaults. Choose a matching state or count entity for each detection overlay.

The **Default camera image refresh** setting applies unless a camera has an override. Faster refresh requests more images and uses more network and server capacity. Tapping a supported tile asks the Echo's native camera viewer to open that feed.

### Lights, temperature, and cards

Expand **Choose lights** or **Temperature sensors**, then tick the entities for this menu. Light controls offer on/off and brightness where the light supports it. Temperature shows the sensor's value and unit. Cameras, lights, and temperature can share one menu.

Under **System Setup → Saved card library**, open **Custom Card Holder**, add your existing Lovelace card there, and return to choose **Sync saved cards**. In the menu's **Dash contents → Cards**, tick the saved card, then arrange it in the preview. If the library reports a missing card, restore the source in the holder and sync again, or use **Remove missing card** and confirm to clear its references.

## 3. Add top-bar controls

**Menu Bar** applies to the selected Dash across its menus.

- **Menu-bar stats:** Use **Add time**, **Add temperature**, or **Add sensor value**. The temperature picker is separate from the general sensor picker.
- **Call:** Under **Menu-bar stats**, choose **Add call**, set the label and icon, and choose an Echo or **Show available Echos**. Voice is supported, with Video shown as unavailable. Apply the Dash and use the Call button on the Echo to open the chooser. Select a recipient only when you intend to place a call.
- **Menu-bar toggles:** Set the button text, state entity, and on/off actions. The state entity determines the displayed text and colour.
- **Preview → Menu bar:** Set the grid columns, rows and overflow. Use the move handle or resize corner, and open the cog for extra settings. Use **Save Draft** before applying.

## 4. Save and apply

Open **Deployment** from the builder sidebar.

1. Choose the destination **Echo Show**. Check the device name before applying.
2. Confirm the selected Echo, then configure **Dashboard when idle** and **Kiosk on this Echo**. EchoShowDashBuilder always applies the dashboard in **Streamed** mode; DashCast is required.
3. Press **Save Dash** to store the selected named setup for later. It does not change an Echo.
4. Press **Apply Dash to Echo** to save that setup, create or replace this Echo's builder-created dashboard, and attach it. The library copy remains available.

Editing a saved Dash does not silently update an Echo. Apply it again to replace the previous builder-created copy for that device. **Echo dashboards applied from this builder** lists current copies.

To assign an ordinary Home Assistant dashboard instead, expand **Apply a standard Home Assistant dashboard**, choose one, and press **Apply standard dashboard**. This uses that dashboard's path without changing its contents or adding a kiosk override.

## 5. Check the result

Check the top buttons, content fit, and actions on the physical Echo. The illustration shows how a four-camera layout can look.

![Illustrated Echo menu bar above four blurred synthetic camera tiles](images/show-8-demo.svg)

If the Echo still shows an old page, verify its selection and current assignment in the builder, then reload the Echo dashboard. Test navigation and controls on the intended device.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Empty menu | Open **Dash contents** and confirm the intended entities or cards are selected. |
| Stale camera image | Check the camera in Home Assistant and its refresh setting. |
| Toggle text or colour stays unchanged | Check that its state entity changes after the action. |
| Content is cut off | Try **Fit to remaining area** or **Scrollable below menu**. |
| Echo shows an earlier Dash | Verify the device selection, then apply the saved Dash again. |
| Builder is not in the sidebar | Confirm both Marketplace packages are installed, restart Home Assistant once, then reload the browser. Check **Settings → Dashboards → Resources** for the Marketplace JavaScript module. |
| Deployment says no Echo or no attach actions | Confirm the TECHO5 Echo is connected to Home Assistant and that its dashboard, dashboard-to-show, and dashboard-when-idle entities are available. |
| Streamed presentation is unavailable | Configure the DashCast server and key in the Echo Dash Builder integration, then reopen Deployment and confirm **DashCast connection** reports a central server profile. |
| A selected card is missing | Restore the card in the Custom Card Holder and run **Sync saved cards**, or remove the missing-card reference from the menu after confirming. |

For installation and builds, see the [README](../README.md) and [development deployment guide](PERMANENT_DEV_DEPLOYMENT.md).
# Camera image sizing

Each camera's cog in the Menu layout preview opens its settings. **Tile width** and **Tile height** control the camera's grid footprint; **Image zoom** enlarges the feed inside that footprint; **Offset X** and **Offset Y** freely reposition the framed image from -100% to +100%. These controls update the preview while the modal remains open.

**Image fit** controls how the feed fills the tile:

- **Adaptive (fill tile)** fills the tile and crops the least important edges when the camera aspect ratio differs from the tile.
- **Contain (show whole feed)** shows the complete feed and may leave black bands.
- **Cover (fill and crop)** fills the tile and crops edges deliberately.

Adaptive and Cover both fill the tile. Use Contain when seeing the entire camera frame matters more than eliminating empty space.
