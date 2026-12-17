import { EchoMenu } from "./runtime/menu";
import { EchoCameraTile } from "./runtime/camera-tile";
import { EchoLightControls, EchoTemperatureReadings } from "./runtime/entity-tiles";
import { EchoCardLayout } from "./runtime/card-layout";
import { EchoMenuCanvas } from "./runtime/canvas";
import { EchoMenuMessage, EchoMenuContent } from "./runtime/menu-content";

export type { CanvasPosition } from "./runtime/ha";

if (!customElements.get('echo-menu')) customElements.define('echo-menu', EchoMenu);
if (!customElements.get('echo-camera-tile')) customElements.define('echo-camera-tile', EchoCameraTile);
if (!customElements.get('echo-light-controls')) customElements.define('echo-light-controls', EchoLightControls);
if (!customElements.get('echo-temperature-readings')) customElements.define('echo-temperature-readings', EchoTemperatureReadings);
if (!customElements.get('echo-card-layout')) customElements.define('echo-card-layout', EchoCardLayout);
if (!customElements.get('echo-menu-canvas')) customElements.define('echo-menu-canvas', EchoMenuCanvas);
if (!customElements.get('echo-menu-message')) customElements.define('echo-menu-message', EchoMenuMessage);
if (!customElements.get('echo-menu-content')) customElements.define('echo-menu-content', EchoMenuContent);
