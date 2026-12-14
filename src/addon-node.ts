import { createRequire } from "node:module";

/** The C addon, loaded with Node's `require`. */
export const addon: unknown = createRequire(import.meta.url)("../build/Release/toxcore.node");
