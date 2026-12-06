/**
 * Development builds only: the kit's chat thread with sample data (step 7 preview), opened
 * from Account. The route is guarded in the root layout and redirects in release builds.
 */
import { Redirect } from "expo-router";
import { KitPreview } from "../dev/KitPreview";

export default function DevPreviewScreen() {
	if (!__DEV__) return <Redirect href="/" />;
	return <KitPreview />;
}
