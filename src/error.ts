/**
 * An error from a toxcore function. Each function has a subclass with the
 * error codes of that function. TypeScript can check that a `switch` on `code`
 * handles every one.
 */
export class ToxError<Code extends string = string> extends Error {
  /** The C error code without the enum prefix: `PORT_ALLOC`. */
  readonly code: Code;
  /** The C function that failed: `tox_new`. */
  readonly operation: string;

  constructor(code: Code, operation: string) {
    super(`${operation}: ${code}`);
    this.name = new.target.name;
    this.code = code;
    this.operation = operation;
  }
}
