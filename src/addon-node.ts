import { createRequire } from "node:module";

/** The C++ addon, loaded with Node's `require`. */
const addon: any = createRequire(import.meta.url)("../build/Release/toxcore.node");
export default addon;
