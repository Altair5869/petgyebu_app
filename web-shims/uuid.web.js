// Apps in Toss build only (see metro.config.js). expo-modules-core's web uuid keeps an
// eval('require') fallback for Node, which the Apps in Toss review rejects. Inside the Toss WebView
// crypto.randomUUID always exists, so v4 uses it directly; v5 and the namespaces are unchanged.
import sha1 from '../node_modules/expo-modules-core/build/uuid/lib/sha1';
import v35 from '../node_modules/expo-modules-core/build/uuid/lib/v35';
import { Uuidv5Namespace } from '../node_modules/expo-modules-core/build/uuid/uuid.types';

const uuid = {
  v4: () => crypto.randomUUID(),
  v5: v35('v5', 0x50, sha1),
  namespace: Uuidv5Namespace,
};

export default uuid;
