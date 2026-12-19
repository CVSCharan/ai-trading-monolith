// Preloaded by bunfig.toml before any test module, so Testing Library sees a
// global document at module-eval time (it captures `document` on import).

import { GlobalRegistrator } from '@happy-dom/global-registrator';

if (!globalThis.window) {
  GlobalRegistrator.register({ url: 'http://localhost:5173' });
}

// React 18 test act() support.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
