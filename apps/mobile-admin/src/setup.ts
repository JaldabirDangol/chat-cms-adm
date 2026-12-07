// Imported first by index.ts (side effect only).
import { alerts } from "./alerts";
import { setupPlatform } from "./platform";

setupPlatform();
alerts.start();
