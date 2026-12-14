import { toBytes, type Text } from "./bytes.ts";
import { addon, type PassKeyHandle } from "./native.ts";

/**
 * Encrypt data with a passphrase, such as savedata before writing it to disk.
 * Each call derives the key again, which is slow on purpose. To encrypt more
 * than once, derive a `PassKey`.
 *
 * @throws {EncryptionError}
 */
export function passEncrypt(plaintext: Uint8Array, passphrase: Text): Uint8Array {
  return addon.tox_pass_encrypt(plaintext, toBytes(passphrase));
}

/** @throws {DecryptionError} */
export function passDecrypt(ciphertext: Uint8Array, passphrase: Text): Uint8Array {
  return addon.tox_pass_decrypt(ciphertext, toBytes(passphrase));
}

/**
 * The salt of encrypted data, for `PassKey.deriveWithSalt`.
 *
 * @throws {GetSaltError}
 */
export function getSalt(ciphertext: Uint8Array): Uint8Array {
  return addon.tox_get_salt(ciphertext);
}

/** Check for the header of data that `passEncrypt` or a `PassKey` encrypted. */
export function isDataEncrypted(data: Uint8Array): boolean {
  return addon.tox_is_data_encrypted(data);
}

/**
 * A key derived from a passphrase. Disposing of it, with `using` or
 * `[Symbol.dispose]()`, erases it from memory. After that, everything but
 * disposing again throws an error with the code `ERR_USE_AFTER_CLOSE`.
 */
export class PassKey implements Disposable {
  readonly #handle: PassKeyHandle;

  private constructor(handle: PassKeyHandle) {
    this.#handle = handle;
  }

  /**
   * Derive a key with a new random salt.
   *
   * @throws {KeyDerivationError}
   */
  static derive(passphrase: Text): PassKey {
    return new PassKey(addon.tox_pass_key_derive(toBytes(passphrase)));
  }

  /**
   * Derive the key that encrypted data with this salt.
   *
   * @throws {KeyDerivationError}
   */
  static deriveWithSalt(passphrase: Text, salt: Uint8Array): PassKey {
    return new PassKey(addon.tox_pass_key_derive_with_salt(toBytes(passphrase), salt));
  }

  /** @throws {EncryptionError} */
  encrypt(plaintext: Uint8Array): Uint8Array {
    return addon.tox_pass_key_encrypt(this.#handle, plaintext);
  }

  /** @throws {DecryptionError} */
  decrypt(ciphertext: Uint8Array): Uint8Array {
    return addon.tox_pass_key_decrypt(this.#handle, ciphertext);
  }

  [Symbol.dispose](): void {
    addon.tox_pass_key_free(this.#handle);
  }
}
