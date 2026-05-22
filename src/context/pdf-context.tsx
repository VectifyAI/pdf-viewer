import { createContext } from "react";

import type { PdfStore } from "./pdf-store";

// Internal — consumers read state via granular hooks, not this context.
const PdfContext = createContext<PdfStore | null>(null);

export const PdfProvider = PdfContext.Provider;
export { PdfContext };
