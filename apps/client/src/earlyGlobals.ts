// Hermes doesn't have `Symbol.dispose` yet. Create it here, before any class with a dispose method is defined.
if (Symbol.dispose === undefined) {
  Object.defineProperty(Symbol, "dispose", { value: Symbol("Symbol.dispose") });
}
