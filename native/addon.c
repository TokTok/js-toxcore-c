/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "addon.h"

#include <stdio.h>
#include <stdlib.h>

/* Per-environment data. `errors` maps C error enum names to their TypeScript
 * classes. */
typedef struct Addon {
    napi_ref errors;
} Addon;

/* The data of empty arrays. Node gives them NULL, and C takes NULL to mean no
 * array at all. */
static const uint8_t no_bytes[1];
static const int16_t no_samples[1];

/* The buffer for empty results. Node gives empty arrays NULL, and toxcore's
 * getters reject NULL even for 0 bytes.
 *
 * TODO(iphydf): Remove once toxcore's getters take NULL for 0 bytes. */
static uint8_t no_room[1];

/* The type tag of Instance externals. Other values don't have it. */
static const napi_type_tag instance_tag = {0x7a8b1c2d3e4f5061ULL, 0x92a3b4c5d6e7f809ULL};

/* Throw the error of a failed Node-API call, unless one is pending already. */
void throw_last_error(napi_env env)
{
    bool pending = false;
    napi_is_exception_pending(env, &pending);

    if (pending) {
        return;
    }

    const napi_extended_error_info *info = NULL;
    napi_get_last_error_info(env, &info);
    napi_throw_error(env, NULL,
        info != NULL && info->error_message != NULL ? info->error_message : "Node-API call failed");
}

#define CALL(env, call)            \
    do {                           \
        if ((call) != napi_ok) {   \
            throw_last_error(env); \
            return NULL;           \
        }                          \
    } while (0)

napi_value throw_tox_error(napi_env env, const char *type, const char *function, const char *code)
{
    Addon *addon = NULL;
    CALL(env, napi_get_instance_data(env, (void **)&addon));

    napi_value errors;
    napi_value cls;
    napi_value args[2];
    napi_value error;
    CALL(env, napi_get_reference_value(env, addon->errors, &errors));
    CALL(env, napi_get_named_property(env, errors, type, &cls));
    CALL(env, napi_create_string_utf8(env, code, NAPI_AUTO_LENGTH, &args[0]));
    CALL(env, napi_create_string_utf8(env, function, NAPI_AUTO_LENGTH, &args[1]));
    CALL(env, napi_new_instance(env, cls, 2, args, &error));
    napi_throw(env, error);
    return NULL;
}

/* Throw a TypeError that says what `name` must be, and stop reading. */
static void fail_expected(Call *c, const char *name, const char *expected)
{
    char message[128];
    snprintf(message, sizeof(message), "%s must be %s", name, expected);
    napi_throw_type_error(c->env, NULL, message);
    c->ok = false;
}

/* Get the next argument, or NULL if reading stopped. */
static napi_value next_arg(Call *c) { return c->ok ? c->args[c->next++] : NULL; }

Call call_start(napi_env env, napi_callback_info info, size_t count)
{
    Call c = {env, {NULL}, 0, true};
    size_t argc = sizeof(c.args) / sizeof(c.args[0]);

    if (napi_get_cb_info(env, info, &argc, c.args, NULL, NULL) != napi_ok) {
        throw_last_error(env);
        c.ok = false;
    } else if (argc != count) {
        napi_throw_type_error(env, NULL, "wrong number of arguments");
        c.ok = false;
    }

    return c;
}

/* Get the Instance of a handle. Throws if it isn't one. */
static Instance *get_instance(napi_env env, napi_value handle)
{
    bool is_instance = false;
    Instance *instance = NULL;

    if (napi_check_object_type_tag(env, handle, &instance_tag, &is_instance) != napi_ok
        || !is_instance) {
        napi_throw_type_error(env, NULL, "not a Tox handle");
        return NULL;
    }

    if (napi_get_value_external(env, handle, (void **)&instance) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    return instance;
}

Instance *arg_live_instance(Call *c)
{
    napi_value value = next_arg(c);

    if (value == NULL) {
        return NULL;
    }

    Instance *instance = get_instance(c->env, value);

    if (instance == NULL) {
        c->ok = false;
        return NULL;
    }

    if (instance->tox == NULL) {
        napi_throw_error(c->env, "ERR_USE_AFTER_CLOSE", "the Tox instance was disposed");
        c->ok = false;
        return NULL;
    }

    return instance;
}

Tox *arg_tox(Call *c)
{
    Instance *instance = arg_live_instance(c);
    return instance != NULL ? instance->tox : NULL;
}

bool arg_bool(Call *c, const char *name)
{
    napi_value value = next_arg(c);
    bool b = false;

    if (value != NULL && napi_get_value_bool(c->env, value, &b) != napi_ok) {
        fail_expected(c, name, "a boolean");
    }

    return b;
}

/* Get an integer from 0 to `max`. */
static double arg_integer(Call *c, const char *name, double max, const char *expected)
{
    napi_value value = next_arg(c);
    double number = 0;

    if (value != NULL
        && (napi_get_value_double(c->env, value, &number) != napi_ok
            || !(number >= 0 && number <= max) || number != (double)(uint64_t)number)) {
        fail_expected(c, name, expected);
        return 0;
    }

    return number;
}

uint8_t arg_u8(Call *c, const char *name)
{
    return (uint8_t)arg_integer(c, name, UINT8_MAX, "an integer from 0 to 255");
}

uint16_t arg_u16(Call *c, const char *name)
{
    return (uint16_t)arg_integer(c, name, UINT16_MAX, "an integer from 0 to 65535");
}

uint32_t arg_u32(Call *c, const char *name)
{
    return (uint32_t)arg_integer(c, name, UINT32_MAX, "a 32-bit unsigned integer");
}

uint64_t arg_u64(Call *c, const char *name)
{
    napi_value value = next_arg(c);
    uint64_t number = 0;
    bool lossless = false;

    if (value != NULL
        && (napi_get_value_bigint_uint64(c->env, value, &number, &lossless) != napi_ok
            || !lossless)) {
        fail_expected(c, name, "a 64-bit unsigned bigint");
        return 0;
    }

    return number;
}

const uint8_t *arg_bytes(Call *c, const char *name, size_t *length)
{
    napi_value value = next_arg(c);
    bool is_typedarray = false;
    napi_typedarray_type type;
    void *data = NULL;
    *length = 0;

    if (value == NULL) {
        return NULL;
    }

    if (napi_is_typedarray(c->env, value, &is_typedarray) != napi_ok || !is_typedarray
        || napi_get_typedarray_info(c->env, value, &type, length, &data, NULL, NULL) != napi_ok
        || type != napi_uint8_array) {
        fail_expected(c, name, "a Uint8Array");
        *length = 0;
        return NULL;
    }

    return data != NULL ? (const uint8_t *)data : no_bytes;
}

const int16_t *arg_int16s(Call *c, const char *name, size_t *length)
{
    napi_value value = next_arg(c);
    bool is_typedarray = false;
    napi_typedarray_type type;
    void *data = NULL;
    *length = 0;

    if (value == NULL) {
        return NULL;
    }

    if (napi_is_typedarray(c->env, value, &is_typedarray) != napi_ok || !is_typedarray
        || napi_get_typedarray_info(c->env, value, &type, length, &data, NULL, NULL) != napi_ok
        || type != napi_int16_array) {
        fail_expected(c, name, "an Int16Array");
        *length = 0;
        return NULL;
    }

    return data != NULL ? (const int16_t *)data : no_samples;
}

const uint8_t *arg_fixed(Call *c, const char *name, size_t size)
{
    size_t length;
    const uint8_t *data = arg_bytes(c, name, &length);

    if (c->ok && length != size) {
        char message[128];
        snprintf(message, sizeof(message), "%s must be %zu bytes long", name, size);
        napi_throw_range_error(c->env, NULL, message);
        c->ok = false;
        return NULL;
    }

    return data;
}

const uint8_t *arg_optional_fixed(Call *c, const char *name, size_t size)
{
    napi_valuetype type;

    if (!c->ok) {
        return NULL;
    }

    if (napi_typeof(c->env, c->args[c->next], &type) != napi_ok) {
        throw_last_error(c->env);
        c->ok = false;
        return NULL;
    }

    if (type == napi_undefined) {
        ++c->next;
        return NULL;
    }

    return arg_fixed(c, name, size);
}

char *arg_string(Call *c, const char *name)
{
    napi_value value = next_arg(c);
    size_t length;

    if (value == NULL) {
        return NULL;
    }

    if (napi_get_value_string_utf8(c->env, value, NULL, 0, &length) != napi_ok) {
        fail_expected(c, name, "a string");
        return NULL;
    }

    char *string = (char *)malloc(length + 1);

    if (string == NULL) {
        napi_throw_error(c->env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        c->ok = false;
        return NULL;
    }

    if (napi_get_value_string_utf8(c->env, value, string, length + 1, &length) != napi_ok) {
        free(string);
        throw_last_error(c->env);
        c->ok = false;
        return NULL;
    }

    /* C would stop reading at the NUL. */
    if (strlen(string) != length) {
        char message[128];
        snprintf(message, sizeof(message), "%s can't contain a NUL character", name);
        free(string);
        napi_throw_range_error(c->env, NULL, message);
        c->ok = false;
        return NULL;
    }

    return string;
}

size_t arg_enum(
    Call *c, const char *name, const char *prefix, const char *const *names, size_t count)
{
    napi_value value = next_arg(c);
    char string[64];
    size_t length;

    if (value == NULL) {
        return 0;
    }

    if (napi_get_value_string_utf8(c->env, value, string, sizeof(string), &length) != napi_ok) {
        fail_expected(c, name, "a string");
        return 0;
    }

    for (size_t i = 0; i < count; ++i) {
        const char *member = names[i] + strlen(prefix);

        if (strlen(member) == length && memcmp(member, string, length) == 0) {
            return i;
        }
    }

    char message[128];
    snprintf(message, sizeof(message), "%s can't be \"%s\"", name, string);
    napi_throw_range_error(c->env, NULL, message);
    c->ok = false;
    return 0;
}

Tox_Message_Type arg_message_type(Call *c)
{
    static const Tox_Message_Type types[] = {TOX_MESSAGE_TYPE_NORMAL, TOX_MESSAGE_TYPE_ACTION};
    const char *names[]
        = {tox_message_type_to_string(types[0]), tox_message_type_to_string(types[1])};
    return types[arg_enum(c, "type", "TOX_MESSAGE_TYPE_", names, 2)];
}

Tox_User_Status arg_user_status(Call *c)
{
    static const Tox_User_Status statuses[]
        = {TOX_USER_STATUS_NONE, TOX_USER_STATUS_AWAY, TOX_USER_STATUS_BUSY};
    const char *names[] = {tox_user_status_to_string(statuses[0]),
        tox_user_status_to_string(statuses[1]), tox_user_status_to_string(statuses[2])};
    return statuses[arg_enum(c, "status", "TOX_USER_STATUS_", names, 3)];
}

napi_value make_bool(napi_env env, bool value)
{
    napi_value result;
    CALL(env, napi_get_boolean(env, value, &result));
    return result;
}

napi_value make_u32(napi_env env, uint32_t value)
{
    napi_value result;
    CALL(env, napi_create_uint32(env, value, &result));
    return result;
}

napi_value make_u64(napi_env env, uint64_t value)
{
    napi_value result;
    CALL(env, napi_create_bigint_uint64(env, value, &result));
    return result;
}

napi_value new_bytes(napi_env env, size_t size, uint8_t **data)
{
    void *bytes = NULL;
    napi_value buffer;
    napi_value array;
    CALL(env, napi_create_arraybuffer(env, size, &bytes, &buffer));
    CALL(env, napi_create_typedarray(env, napi_uint8_array, size, buffer, 0, &array));
    *data = size > 0 ? (uint8_t *)bytes : no_room;
    return array;
}

napi_value make_bytes(napi_env env, const uint8_t *bytes, size_t length)
{
    uint8_t *data = NULL;
    napi_value array = new_bytes(env, length, &data);

    if (array != NULL && length > 0) {
        memcpy(data, bytes, length);
    }

    return array;
}

napi_value make_string(napi_env env, const char *string)
{
    napi_value result;
    CALL(env, napi_create_string_utf8(env, string, NAPI_AUTO_LENGTH, &result));
    return result;
}

napi_value make_enum(napi_env env, const char *name, const char *prefix)
{
    return make_string(env, name + strlen(prefix));
}

napi_value make_u32_list(napi_env env, const uint32_t *numbers, size_t count)
{
    napi_value list;
    CALL(env, napi_create_array_with_length(env, count, &list));

    for (size_t i = 0; i < count; ++i) {
        napi_value number = make_u32(env, numbers[i]);

        if (number == NULL) {
            return NULL;
        }

        CALL(env, napi_set_element(env, list, (uint32_t)i, number));
    }

    return list;
}

napi_value make_constants(napi_env env, const Constant *constants, size_t count)
{
    napi_value object;
    CALL(env, napi_create_object(env, &object));

    for (size_t i = 0; i < count; ++i) {
        if (!set_property(env, object, constants[i].name, make_u32(env, constants[i].value))) {
            return NULL;
        }
    }

    CALL(env, napi_object_freeze(env, object));
    return object;
}

bool set_property(napi_env env, napi_value object, const char *name, napi_value value)
{
    if (value == NULL || napi_set_named_property(env, object, name, value) != napi_ok) {
        throw_last_error(env);
        return false;
    }

    return true;
}

static void finalize_instance(napi_env env, void *data, void *hint)
{
    (void)env;
    (void)hint;
    Instance *instance = (Instance *)data;

    if (instance->av != NULL) {
        kill_av(instance->av);
    }

    if (instance->tox != NULL) {
        tox_kill(instance->tox);
    }

    if (instance->log != NULL) {
        release_log(instance->log);
    }

    free_keys(instance);
    free(instance);
}

napi_value wrap_tox(napi_env env, Tox *tox, Log *log)
{
    Instance *instance = (Instance *)calloc(1, sizeof(Instance));
    napi_value handle;

    if (instance == NULL) {
        tox_kill(tox);

        if (log != NULL) {
            release_log(log);
        }

        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    instance->tox = tox;
    instance->log = log;

    if (napi_create_external(env, instance, finalize_instance, NULL, &handle) != napi_ok) {
        finalize_instance(env, instance, NULL);
        throw_last_error(env);
        return NULL;
    }

    CALL(env, napi_type_tag_object(env, handle, &instance_tag));
    return handle;
}

napi_value kill_tox(napi_env env, napi_value handle)
{
    Instance *instance = get_instance(env, handle);

    if (instance != NULL && instance->av != NULL) {
        kill_av(instance->av);
    }

    if (instance != NULL && instance->tox != NULL) {
        tox_kill(instance->tox);
        instance->tox = NULL;
    }

    if (instance != NULL && instance->log != NULL) {
        release_log(instance->log);
        instance->log = NULL;
    }

    if (instance != NULL) {
        free_keys(instance);
    }

    return NULL;
}

static napi_value js_set_errors(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Addon *addon = NULL;

    if (!c.ok) {
        return NULL;
    }

    CALL(env, napi_get_instance_data(env, (void **)&addon));

    if (addon->errors != NULL) {
        CALL(env, napi_delete_reference(env, addon->errors));
    }

    CALL(env, napi_create_reference(env, c.args[0], 1, &addon->errors));
    return NULL;
}

bool define_functions(
    napi_env env, napi_value exports, const napi_property_descriptor *functions, size_t count)
{
    if (napi_define_properties(env, exports, count, functions) != napi_ok) {
        throw_last_error(env);
        return false;
    }

    return true;
}

static void finalize_addon(napi_env env, void *data, void *hint)
{
    (void)hint;
    Addon *addon = (Addon *)data;

    if (addon->errors != NULL) {
        napi_delete_reference(env, addon->errors);
    }

    free(addon);
}

NAPI_MODULE_INIT()
{
    Addon *addon = (Addon *)calloc(1, sizeof(Addon));

    if (addon == NULL) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    if (napi_set_instance_data(env, addon, finalize_addon, NULL) != napi_ok) {
        free(addon);
        throw_last_error(env);
        return NULL;
    }

    const napi_property_descriptor functions[] = {FUNCTION(set_errors)};

    if (!define_functions(env, exports, functions, 1) || !define_tox(env, exports)
        || !define_friend(env, exports) || !define_file(env, exports)
        || !define_conference(env, exports) || !define_group(env, exports)
        || !define_events(env, exports) || !define_encryptsave(env, exports)
        || !define_toxav(env, exports)) {
        return NULL;
    }

    return exports;
}
