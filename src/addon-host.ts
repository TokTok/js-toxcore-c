/** The global through which a runtime other than Node, such as Hermes in an app, loads Node-API addons. */
type RequireNodeAddon = (specifier: string) => unknown;

const requireNodeAddon = (globalThis as { requireNodeAddon?: RequireNodeAddon }).requireNodeAddon;
if (requireNodeAddon === undefined) {
  throw new Error("js-toxcore-c needs Node.js, or a runtime that provides requireNodeAddon.");
}

/**
 * The C++ addon, loaded by the host. We pass the path of the addon in this
 * package, and the host finds the file.
 */
const addon: any = requireNodeAddon("js-toxcore-c/build/Release/toxcore.node");
export default addon;
