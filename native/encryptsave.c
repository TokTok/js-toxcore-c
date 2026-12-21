/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdlib.h>
#include <tox/toxencryptsave.h>

#include "addon.h"

/* TODO(iphydf): Toxcore renames `TOX_PASS_*_LENGTH` to `TOX_PASS_*_SIZE`. */

/* A pass key as JavaScript holds it. The pointer is NULL once it's disposed. */
typedef struct Pass_Key_Instance {
    Tox_Pass_Key *key;
} Pass_Key_Instance;

/* The type tag of Pass_Key_Instance externals. */
static const napi_type_tag pass_key_tag = {0x3c4d5e6f708192a3ULL, 0xb4c5d6e7f8091a2bULL};

static void finalize_pass_key(napi_env env, void *data, void *hint)
{
    (void)env;
    (void)hint;
    Pass_Key_Instance *instance = (Pass_Key_Instance *)data;
    tox_pass_key_free(instance->key);
    free(instance);
}

/* Make a handle for a new pass key, which then belongs to the handle. */
static napi_value wrap_pass_key(napi_env env, Tox_Pass_Key *key)
{
    Pass_Key_Instance *instance = (Pass_Key_Instance *)calloc(1, sizeof(Pass_Key_Instance));
    napi_value handle;

    if (instance == NULL) {
        tox_pass_key_free(key);
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    instance->key = key;

    if (napi_create_external(env, instance, finalize_pass_key, NULL, &handle) != napi_ok) {
        finalize_pass_key(env, instance, NULL);
        throw_last_error(env);
        return NULL;
    }

    if (napi_type_tag_object(env, handle, &pass_key_tag) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    return handle;
}

/* Get the Pass_Key_Instance of the next argument. Throws if it isn't one. */
static Pass_Key_Instance *arg_instance(Call *c)
{
    bool is_pass_key = false;
    Pass_Key_Instance *instance = NULL;

    if (!c->ok) {
        return NULL;
    }

    napi_value handle = c->args[c->next++];

    if (napi_check_object_type_tag(c->env, handle, &pass_key_tag, &is_pass_key) != napi_ok
        || !is_pass_key) {
        napi_throw_type_error(c->env, NULL, "not a pass key handle");
        c->ok = false;
        return NULL;
    }

    if (napi_get_value_external(c->env, handle, (void **)&instance) != napi_ok) {
        throw_last_error(c->env);
        c->ok = false;
        return NULL;
    }

    return instance;
}

/* Get a live pass key. Throws ERR_USE_AFTER_CLOSE for a disposed one. */
static const Tox_Pass_Key *arg_pass_key(Call *c)
{
    Pass_Key_Instance *instance = arg_instance(c);

    if (instance != NULL && instance->key == NULL) {
        napi_throw_error(c->env, "ERR_USE_AFTER_CLOSE", "the pass key was disposed");
        c->ok = false;
    }

    return instance != NULL ? instance->key : NULL;
}

static napi_value js_tox_pass_encrypt(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    size_t plaintext_len;
    const uint8_t *plaintext = arg_bytes(&c, "plaintext", &plaintext_len);
    size_t passphrase_len;
    const uint8_t *passphrase = arg_bytes(&c, "passphrase", &passphrase_len);
    uint8_t *ciphertext;

    if (!c.ok) {
        return NULL;
    }

    napi_value result
        = new_bytes(env, plaintext_len + TOX_PASS_ENCRYPTION_EXTRA_LENGTH, &ciphertext);

    if (result == NULL) {
        return NULL;
    }

    Tox_Err_Encryption err;
    tox_pass_encrypt(plaintext, plaintext_len, passphrase, passphrase_len, ciphertext, &err);
    CHECK_ERROR(env, err, Tox_Err_Encryption, TOX_ERR_ENCRYPTION_, tox_err_encryption_to_string,
        "tox_pass_encrypt");
    return result;
}

static napi_value js_tox_pass_decrypt(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    size_t ciphertext_len;
    const uint8_t *ciphertext = arg_bytes(&c, "ciphertext", &ciphertext_len);
    size_t passphrase_len;
    const uint8_t *passphrase = arg_bytes(&c, "passphrase", &passphrase_len);
    uint8_t *plaintext;

    if (!c.ok) {
        return NULL;
    }

    if (ciphertext_len < TOX_PASS_ENCRYPTION_EXTRA_LENGTH) {
        return throw_tox_error(env, "Tox_Err_Decryption", "tox_pass_decrypt", "INVALID_LENGTH");
    }

    napi_value result
        = new_bytes(env, ciphertext_len - TOX_PASS_ENCRYPTION_EXTRA_LENGTH, &plaintext);

    if (result == NULL) {
        return NULL;
    }

    Tox_Err_Decryption err;
    tox_pass_decrypt(ciphertext, ciphertext_len, passphrase, passphrase_len, plaintext, &err);
    CHECK_ERROR(env, err, Tox_Err_Decryption, TOX_ERR_DECRYPTION_, tox_err_decryption_to_string,
        "tox_pass_decrypt");
    return result;
}

static napi_value js_tox_pass_key_derive(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    size_t passphrase_len;
    const uint8_t *passphrase = arg_bytes(&c, "passphrase", &passphrase_len);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Key_Derivation err;
    Tox_Pass_Key *key = tox_pass_key_derive(passphrase, passphrase_len, &err);
    CHECK_ERROR(env, err, Tox_Err_Key_Derivation, TOX_ERR_KEY_DERIVATION_,
        tox_err_key_derivation_to_string, "tox_pass_key_derive");
    return wrap_pass_key(env, key);
}

static napi_value js_tox_pass_key_derive_with_salt(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    size_t passphrase_len;
    const uint8_t *passphrase = arg_bytes(&c, "passphrase", &passphrase_len);
    const uint8_t *salt = arg_fixed(&c, "salt", TOX_PASS_SALT_LENGTH);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Key_Derivation err;
    Tox_Pass_Key *key = tox_pass_key_derive_with_salt(passphrase, passphrase_len, salt, &err);
    CHECK_ERROR(env, err, Tox_Err_Key_Derivation, TOX_ERR_KEY_DERIVATION_,
        tox_err_key_derivation_to_string, "tox_pass_key_derive_with_salt");
    return wrap_pass_key(env, key);
}

static napi_value js_tox_pass_key_free(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Pass_Key_Instance *instance = arg_instance(&c);

    if (instance != NULL) {
        tox_pass_key_free(instance->key);
        instance->key = NULL;
    }

    return NULL;
}

static napi_value js_tox_pass_key_encrypt(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    const Tox_Pass_Key *key = arg_pass_key(&c);
    size_t plaintext_len;
    const uint8_t *plaintext = arg_bytes(&c, "plaintext", &plaintext_len);
    uint8_t *ciphertext;

    if (!c.ok) {
        return NULL;
    }

    napi_value result
        = new_bytes(env, plaintext_len + TOX_PASS_ENCRYPTION_EXTRA_LENGTH, &ciphertext);

    if (result == NULL) {
        return NULL;
    }

    Tox_Err_Encryption err;
    tox_pass_key_encrypt(key, plaintext, plaintext_len, ciphertext, &err);
    CHECK_ERROR(env, err, Tox_Err_Encryption, TOX_ERR_ENCRYPTION_, tox_err_encryption_to_string,
        "tox_pass_key_encrypt");
    return result;
}

static napi_value js_tox_pass_key_decrypt(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    const Tox_Pass_Key *key = arg_pass_key(&c);
    size_t ciphertext_len;
    const uint8_t *ciphertext = arg_bytes(&c, "ciphertext", &ciphertext_len);
    uint8_t *plaintext;

    if (!c.ok) {
        return NULL;
    }

    if (ciphertext_len < TOX_PASS_ENCRYPTION_EXTRA_LENGTH) {
        return throw_tox_error(env, "Tox_Err_Decryption", "tox_pass_key_decrypt", "INVALID_LENGTH");
    }

    napi_value result
        = new_bytes(env, ciphertext_len - TOX_PASS_ENCRYPTION_EXTRA_LENGTH, &plaintext);

    if (result == NULL) {
        return NULL;
    }

    Tox_Err_Decryption err;
    tox_pass_key_decrypt(key, ciphertext, ciphertext_len, plaintext, &err);
    CHECK_ERROR(env, err, Tox_Err_Decryption, TOX_ERR_DECRYPTION_, tox_err_decryption_to_string,
        "tox_pass_key_decrypt");
    return result;
}

static napi_value js_tox_get_salt(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    size_t length;
    const uint8_t *ciphertext = arg_bytes(&c, "ciphertext", &length);
    Tox_Pass_Salt salt;

    if (!c.ok) {
        return NULL;
    }

    /* tox_get_salt needs a whole header, but takes no length. */
    if (length < TOX_PASS_ENCRYPTION_EXTRA_LENGTH) {
        return throw_tox_error(env, "Tox_Err_Get_Salt", "tox_get_salt", "BAD_FORMAT");
    }

    Tox_Err_Get_Salt err;
    tox_get_salt(ciphertext, salt, &err);
    CHECK_ERROR(
        env, err, Tox_Err_Get_Salt, TOX_ERR_GET_SALT_, tox_err_get_salt_to_string, "tox_get_salt");
    return make_bytes(env, salt, sizeof(salt));
}

static napi_value js_tox_is_data_encrypted(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    size_t length;
    const uint8_t *data = arg_bytes(&c, "data", &length);

    if (!c.ok) {
        return NULL;
    }

    return make_bool(
        env, length >= TOX_PASS_ENCRYPTION_EXTRA_LENGTH && tox_is_data_encrypted(data));
}

bool define_encryptsave(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {
        FUNCTION(tox_pass_encrypt),
        FUNCTION(tox_pass_decrypt),
        FUNCTION(tox_pass_key_derive),
        FUNCTION(tox_pass_key_derive_with_salt),
        FUNCTION(tox_pass_key_free),
        FUNCTION(tox_pass_key_encrypt),
        FUNCTION(tox_pass_key_decrypt),
        FUNCTION(tox_get_salt),
        FUNCTION(tox_is_data_encrypted),
    };
    return define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
