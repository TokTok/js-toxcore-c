import addon from "#addon";

export let parentOf!: <Parent>(handle: Handle<Parent, unknown>) => Parent;
export let keyOf!: <Key>(handle: Handle<unknown, Key>) => Key;

/** Something with a number in toxcore. The key tells us whether the number still belongs to it. */
export abstract class Handle<Parent, Key> {
  readonly #parent: Parent;
  readonly #number: number;
  readonly #key: Key;

  static {
    parentOf = (handle) => handle.#parent;
    keyOf = (handle) => handle.#key;
    addon.classes.open = (handle: Handle<unknown, unknown>) => [
      handle.#parent,
      handle.#number,
      handle.#key,
    ];
  }

  /** @internal This should only be called by the addon. */
  constructor(parent: Parent, number: number, key: Key) {
    this.#parent = parent;
    this.#number = number;
    this.#key = key;
  }

  get number(): number {
    return this.#number;
  }
}
