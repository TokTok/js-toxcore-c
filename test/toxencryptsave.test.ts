import assert from "node:assert/strict";
import { test } from "node:test";

import { Tox } from "../src/index.ts";
import {
  DecryptionError,
  getSalt,
  GetSaltError,
  isDataEncrypted,
  PassKey,
  passDecrypt,
  passEncrypt,
} from "../src/toxencryptsave.ts";
import { options } from "./util.ts";

const data = new TextEncoder().encode("secret data");

test("data encrypted with a passphrase decrypts with it, and only with it", () => {
  const encrypted = passEncrypt(data, "passphrase");
  assert.equal(isDataEncrypted(encrypted), true);
  assert.deepEqual(passDecrypt(encrypted, "passphrase"), data);
  assert.throws(
    () => passDecrypt(encrypted, "wrong"),
    (err) => err instanceof DecryptionError && err.code === "FAILED"
  );
});

test("a pass key made from the salt decrypts the data", () => {
  using key = PassKey.derive("passphrase");
  const encrypted = key.encrypt(data);
  using again = PassKey.deriveWithSalt("passphrase", getSalt(encrypted));
  assert.deepEqual(again.decrypt(encrypted), data);
});

test("data too short to be encrypted throws instead of crashing", () => {
  const short = new Uint8Array(10);
  assert.equal(isDataEncrypted(short), false);
  assert.throws(
    () => passDecrypt(short, "passphrase"),
    (err) => err instanceof DecryptionError && err.code === "INVALID_LENGTH"
  );
  assert.throws(
    () => getSalt(short),
    (err) => err instanceof GetSaltError && err.code === "BAD_FORMAT"
  );
});

test("an encrypted savedata makes the same Tox again", () => {
  using tox = new Tox(options);
  const encrypted = passEncrypt(tox.savedata, "passphrase");
  using again = new Tox({
    ...options,
    savedataType: "TOX_SAVE",
    savedataData: passDecrypt(encrypted, "passphrase"),
  });
  assert.deepEqual(again.publicKey, tox.publicKey);
});

test("a disposed pass key throws instead of crashing", () => {
  const key = PassKey.derive("passphrase");
  key[Symbol.dispose]();
  assert.throws(() => key.encrypt(data), { code: "ERR_USE_AFTER_CLOSE" });
});
