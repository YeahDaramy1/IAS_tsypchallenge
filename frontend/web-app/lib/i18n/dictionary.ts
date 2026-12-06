// Dictionnaire de l'interface : [français (source), anglais, derja tunisienne].
import { PLATFORM } from "./dict.platform";
import { TWIN_CATALOG } from "./dict.twin-catalog";
import { TWIN_ENGINE } from "./dict.twin-engine";
import { TWIN_UI } from "./dict.twin-ui";

export const ENTRIES: [string, string, string][] = [...PLATFORM, ...TWIN_CATALOG, ...TWIN_ENGINE, ...TWIN_UI];
