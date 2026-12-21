/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_ADDON_H
#define JS_TOXCORE_C_NATIVE_ADDON_H

#include <node_api.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#include <tox/tox.h>

/* The arguments of a call, read in order. The first wrong one throws, and the
 * reads after that return zeros. */
typedef struct Call {
    napi_env env;
    napi_value args[8];
    size_t next;
    bool ok;
} Call;

Call call_start(napi_env env, napi_callback_info info, size_t count);

/* Defined in toxav.c. */
typedef struct Av Av;

/* Defined in tox.c. */
typedef struct Log Log;

/* Defined in events.c. */
typedef struct Keys Keys;

/* A Tox instance as JavaScript holds it. `tox` is NULL once it's disposed, and
 * `av` is NULL unless it has a live ToxAV. `log` passes log messages to the
 * log callback, if there is one. `keys` are the keys of group peers, files and
 * conference peers that the events need after toxcore has let them go. */
typedef struct Instance {
    Tox *tox;
    Av *av;
    Log *log;
    /* TODO(iphydf): Remove once toxcore's events have the keys. */
    Keys *keys;
} Instance;

/* Get the Instance of a live Tox. Throws ERR_USE_AFTER_CLOSE for a disposed
 * one. */
Instance *arg_live_instance(Call *c);
/* Get a live Tox. Throws ERR_USE_AFTER_CLOSE for a disposed one. */
Tox *arg_tox(Call *c);
bool arg_bool(Call *c, const char *name);
uint8_t arg_u8(Call *c, const char *name);
uint16_t arg_u16(Call *c, const char *name);
uint32_t arg_u32(Call *c, const char *name);
uint64_t arg_u64(Call *c, const char *name);
/* Get the bytes of a Uint8Array. They belong to the array. */
const uint8_t *arg_bytes(Call *c, const char *name, size_t *length);
/* Get the bytes of a Uint8Array of exactly `size` bytes. */
const uint8_t *arg_fixed(Call *c, const char *name, size_t size);
/* Get the samples of an Int16Array. They belong to the array. */
const int16_t *arg_int16s(Call *c, const char *name, size_t *length);
/* Like arg_fixed, but undefined gives NULL. */
const uint8_t *arg_optional_fixed(Call *c, const char *name, size_t size);
/* Get a string. The caller frees it. */
char *arg_string(Call *c, const char *name);
/* Look up a string argument in the C names of an enum, which start with
 * `prefix`. Returns the index of the name. */
size_t arg_enum(
    Call *c, const char *name, const char *prefix, const char *const *names, size_t count);
Tox_Message_Type arg_message_type(Call *c);
Tox_User_Status arg_user_status(Call *c);

napi_value make_bool(napi_env env, bool value);
napi_value make_u32(napi_env env, uint32_t value);
napi_value make_u64(napi_env env, uint64_t value);
/* Make a Uint8Array with a copy of the bytes. `bytes` may be NULL if there are
 * none. */
napi_value make_bytes(napi_env env, const uint8_t *bytes, size_t length);
/* Make a Uint8Array of `size` bytes for C to write into. */
napi_value new_bytes(napi_env env, size_t size, uint8_t **data);
napi_value make_string(napi_env env, const char *string);
/* Make the string of a C enum name without its prefix. */
napi_value make_enum(napi_env env, const char *name, const char *prefix);
napi_value make_u32_list(napi_env env, const uint32_t *numbers, size_t count);

/* A C constant and its name in TypeScript. */
typedef struct Constant {
    const char *name;
    uint32_t value;
} Constant;

/* Make a frozen object with a property for each constant. */
napi_value make_constants(napi_env env, const Constant *constants, size_t count);

/* Set a property to a value from a make_* function, which may be NULL if it
 * threw. */
bool set_property(napi_env env, napi_value object, const char *name, napi_value value);

/* Throw an instance of the TypeScript class of the C error enum `type`. */
napi_value throw_tox_error(napi_env env, const char *type, const char *function, const char *code);
void throw_last_error(napi_env env);

/* Make a handle for a new Tox. The handle then owns the Tox and the log. */
napi_value wrap_tox(napi_env env, Tox *tox, Log *log);
/* Kill the ToxAV and then the Tox of a handle, if they are still alive. */
napi_value kill_tox(napi_env env, napi_value handle);
/* Kill a ToxAV, if it's still alive. A Tox kills its ToxAV with this before
 * itself, because toxcore can't kill a Tox with a live ToxAV. */
void kill_av(Av *av);
/* Stop passing log messages to the log callback, once the Tox is killed. */
void release_log(Log *log);

/* TODO(iphydf): Remove these with `Keys`. */

/* Remember the id of a file we send. Events after the end of the transfer
 * need it. Returns false if there's no memory. */
bool keep_file_id(
    Instance *instance, Tox_Friend_Number friend_number, Tox_File_Number file, const uint8_t *id);
/* Forget the peers of a group or conference we left. Toxcore reuses the
 * number. */
void forget_group_keys(Instance *instance, Tox_Group_Number group);
void forget_conference_keys(Instance *instance, Tox_Conference_Number conference);
void free_keys(Instance *instance);

/* Throw the TypeScript class of a C error enum unless `err` is its OK value.
 * `prefix` is the enum's member prefix: TOX_ERR_FRIEND_ADD_. */
#define CHECK_ERROR(env, err, type, prefix, to_string, function)                            \
    do {                                                                                    \
        if ((err) != prefix##OK) {                                                          \
            return throw_tox_error(env, #type, function, to_string(err) + strlen(#prefix)); \
        }                                                                                   \
    } while (0)

#define FUNCTION(name) {#name, NULL, js_##name, NULL, NULL, NULL, napi_enumerable, NULL}

bool define_functions(
    napi_env env, napi_value exports, const napi_property_descriptor *functions, size_t count);

bool define_tox(napi_env env, napi_value exports);
bool define_friend(napi_env env, napi_value exports);
bool define_file(napi_env env, napi_value exports);
bool define_conference(napi_env env, napi_value exports);
bool define_group(napi_env env, napi_value exports);
bool define_events(napi_env env, napi_value exports);
bool define_encryptsave(napi_env env, napi_value exports);
bool define_toxav(napi_env env, napi_value exports);

#endif /* JS_TOXCORE_C_NATIVE_ADDON_H */
