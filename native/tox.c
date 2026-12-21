/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "addon.h"

static const struct {
    const char *name;
    void (*set)(Tox_Options *options, bool value);
} bool_options[] = {
    {"ipv6_enabled", tox_options_set_ipv6_enabled},
    {"udp_enabled", tox_options_set_udp_enabled},
    {"local_discovery_enabled", tox_options_set_local_discovery_enabled},
    {"dht_announcements_enabled", tox_options_set_dht_announcements_enabled},
    {"hole_punching_enabled", tox_options_set_hole_punching_enabled},
    {"experimental_groups_persistence", tox_options_set_experimental_groups_persistence},
    {"experimental_disable_dns", tox_options_set_experimental_disable_dns},
};

static const struct {
    const char *name;
    void (*set)(Tox_Options *options, Tox_Port value);
} port_options[] = {
    {"proxy_port", tox_options_set_proxy_port},
    {"start_port", tox_options_set_start_port},
    {"end_port", tox_options_set_end_port},
    {"tcp_port", tox_options_set_tcp_port},
};

/* Read an option as if it were the only argument of a call, or return false if
 * it's undefined. */
static bool option(Call *c, napi_value object, const char *name)
{
    napi_valuetype type;

    if (!c->ok) {
        return false;
    }

    if (napi_get_named_property(c->env, object, name, &c->args[0]) != napi_ok
        || napi_typeof(c->env, c->args[0], &type) != napi_ok) {
        throw_last_error(c->env);
        c->ok = false;
        return false;
    }

    c->next = 0;
    return type != napi_undefined;
}

/* Copy the C-named properties of an object into the options. */
static bool set_options(napi_env env, napi_value object, Tox_Options *options)
{
    Call c = {env, {NULL}, 0, true};
    tox_options_set_experimental_owned_data(options, true);

    for (size_t i = 0; i < sizeof(bool_options) / sizeof(bool_options[0]); ++i) {
        if (option(&c, object, bool_options[i].name)) {
            const bool value = arg_bool(&c, bool_options[i].name);

            if (c.ok) {
                bool_options[i].set(options, value);
            }
        }
    }

    for (size_t i = 0; i < sizeof(port_options) / sizeof(port_options[0]); ++i) {
        if (option(&c, object, port_options[i].name)) {
            const Tox_Port value = arg_u16(&c, port_options[i].name);

            if (c.ok) {
                port_options[i].set(options, value);
            }
        }
    }

    /* TODO(iphydf): Toxcore renames the proxy and savedata types to
     * `Tox_Options_Proxy_Type` and `Tox_Options_Savedata_Type`. */
    if (option(&c, object, "proxy_type")) {
        static const Tox_Proxy_Type types[]
            = {TOX_PROXY_TYPE_NONE, TOX_PROXY_TYPE_HTTP, TOX_PROXY_TYPE_SOCKS5};
        const char *names[] = {tox_proxy_type_to_string(types[0]),
            tox_proxy_type_to_string(types[1]), tox_proxy_type_to_string(types[2])};
        const size_t index = arg_enum(&c, "proxy.type", "TOX_PROXY_TYPE_", names, 3);

        if (c.ok) {
            tox_options_set_proxy_type(options, types[index]);
        }
    }

    if (option(&c, object, "proxy_host")) {
        char *host = arg_string(&c, "proxy.host");

        if (c.ok && !tox_options_set_proxy_host(options, host)) {
            throw_tox_error(env, "Tox_Err_New", "tox_new", "MALLOC");
            c.ok = false;
        }

        free(host);
    }

    if (option(&c, object, "savedata_type")) {
        static const Tox_Savedata_Type types[]
            = {TOX_SAVEDATA_TYPE_NONE, TOX_SAVEDATA_TYPE_TOX_SAVE, TOX_SAVEDATA_TYPE_SECRET_KEY};
        const char *names[] = {tox_savedata_type_to_string(types[0]),
            tox_savedata_type_to_string(types[1]), tox_savedata_type_to_string(types[2])};
        const size_t index = arg_enum(&c, "savedata.type", "TOX_SAVEDATA_TYPE_", names, 3);

        if (c.ok) {
            tox_options_set_savedata_type(options, types[index]);
        }
    }

    if (option(&c, object, "savedata_data")) {
        size_t length;
        const uint8_t *data = arg_bytes(&c, "savedata.data", &length);

        if (c.ok && !tox_options_set_savedata_data(options, data, length)) {
            throw_tox_error(env, "Tox_Err_New", "tox_new", "MALLOC");
            c.ok = false;
        }
    }

    return c.ok;
}

/* Store a log message until the log callback gets it. The strings are in
 * `text`: file, then function, then message. */
typedef struct Log_Message {
    Tox_Log_Level level;
    uint32_t line;
    size_t func_offset;
    size_t message_offset;
    char text[];
} Log_Message;

/* The log callback's thread-safe function. Node can finalise the function
 * before the Tox when it exits, and then sets `function` to NULL. The second
 * of the two to let go frees the Log. */
struct Log {
    napi_threadsafe_function function;
    bool released;
};

static void finalize_log(napi_env env, void *data, void *hint)
{
    (void)env;
    (void)hint;
    Log *log = (Log *)data;
    log->function = NULL;

    if (log->released) {
        free(log);
    }
}

void release_log(Log *log)
{
    log->released = true;

    if (log->function == NULL) {
        free(log);
        return;
    }

    napi_release_threadsafe_function(log->function, napi_tsfn_release);
}

/* Queue a copy of the message for the log callback. Toxcore logs in the
 * middle of its functions, so JavaScript must not run here. */
static void handle_log(Tox *tox, Tox_Log_Level level, const char *file, uint32_t line,
    const char *func, const char *message, void *user_data)
{
    (void)tox;
    const Log *log = (const Log *)user_data;

    if (log->function == NULL) {
        return;
    }

    const size_t file_size = strlen(file) + 1;
    const size_t func_size = strlen(func) + 1;
    const size_t message_size = strlen(message) + 1;
    Log_Message *copy
        = (Log_Message *)malloc(sizeof(Log_Message) + file_size + func_size + message_size);

    if (copy == NULL) {
        return;
    }

    copy->level = level;
    copy->line = line;
    copy->func_offset = file_size;
    copy->message_offset = file_size + func_size;
    memcpy(copy->text, file, file_size);
    memcpy(copy->text + copy->func_offset, func, func_size);
    memcpy(copy->text + copy->message_offset, message, message_size);

    if (napi_call_threadsafe_function(log->function, copy, napi_tsfn_nonblocking) != napi_ok) {
        free(copy);
    }
}

/* Pass a queued log message to the log callback. */
static void call_log(napi_env env, napi_value callback, void *context, void *data)
{
    (void)context;
    Log_Message *message = (Log_Message *)data;
    napi_value object;
    napi_value undefined;

    /* env is NULL if the queue is being dropped. */
    if (env != NULL && callback != NULL && napi_create_object(env, &object) == napi_ok
        && set_property(env, object, "level",
            make_enum(env, tox_log_level_to_string(message->level), "TOX_LOG_LEVEL_"))
        && set_property(env, object, "file", make_string(env, message->text))
        && set_property(env, object, "line", make_u32(env, message->line))
        && set_property(env, object, "func", make_string(env, message->text + message->func_offset))
        && set_property(
            env, object, "message", make_string(env, message->text + message->message_offset))
        && napi_get_undefined(env, &undefined) == napi_ok) {
        napi_call_function(env, undefined, callback, 1, &object, NULL);
    }

    free(message);
}

/* Make the log for the `log_callback` option, or set `log` to NULL if there's
 * no callback. */
static bool make_log(napi_env env, napi_value object, Log **log)
{
    napi_value callback;
    napi_value name;
    napi_valuetype type;
    *log = NULL;

    if (napi_get_named_property(env, object, "log_callback", &callback) != napi_ok
        || napi_typeof(env, callback, &type) != napi_ok) {
        throw_last_error(env);
        return false;
    }

    if (type == napi_undefined) {
        return true;
    }

    if (type != napi_function) {
        napi_throw_type_error(env, NULL, "logCallback must be a function");
        return false;
    }

    Log *made = (Log *)calloc(1, sizeof(Log));

    if (made == NULL) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return false;
    }

    if (napi_create_string_utf8(env, "toxcore log", NAPI_AUTO_LENGTH, &name) != napi_ok
        || napi_create_threadsafe_function(
               env, callback, NULL, name, 0, 1, made, finalize_log, NULL, call_log, &made->function)
            != napi_ok) {
        free(made);
        throw_last_error(env);
        return false;
    }

    /* The log doesn't keep Node running. */
    if (napi_unref_threadsafe_function(env, made->function) != napi_ok) {
        release_log(made);
        throw_last_error(env);
        return false;
    }

    *log = made;
    return true;
}

static napi_value js_tox_new(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Options_New options_err;
    Tox_Options *options = tox_options_new(&options_err);
    CHECK_ERROR(env, options_err, Tox_Err_Options_New, TOX_ERR_OPTIONS_NEW_,
        tox_err_options_new_to_string, "tox_options_new");

    Log *log;

    if (!set_options(env, c.args[0], options) || !make_log(env, c.args[0], &log)) {
        tox_options_free(options);
        return NULL;
    }

    if (log != NULL) {
        tox_options_set_log_callback(options, handle_log);
        tox_options_set_log_user_data(options, log);
    }

    Tox_Err_New err;
    Tox *tox = tox_new(options, &err);
    tox_options_free(options);

    if (err != TOX_ERR_NEW_OK && log != NULL) {
        release_log(log);
    }

    CHECK_ERROR(env, err, Tox_Err_New, TOX_ERR_NEW_, tox_err_new_to_string, "tox_new");
    return wrap_tox(env, tox, log);
}

static napi_value js_tox_kill(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    return c.ok ? kill_tox(env, c.args[0]) : NULL;
}

static napi_value js_tox_get_savedata(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    napi_value result = new_bytes(env, tox_get_savedata_size(tox), &data);

    if (result != NULL) {
        tox_get_savedata(tox, data);
    }

    return result;
}

/* Call tox_bootstrap or tox_add_tcp_relay. */
static napi_value add_node(napi_env env, napi_callback_info info, const char *function,
    bool (*add)(Tox *, const char *, Tox_Port, const uint8_t *, Tox_Err_Bootstrap *))
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    char *host = arg_string(&c, "host");
    const Tox_Port port = arg_u16(&c, "port");
    const uint8_t *dht_id = arg_fixed(&c, "dht_id", TOX_DHT_ID_SIZE);

    if (!c.ok) {
        free(host);
        return NULL;
    }

    Tox_Err_Bootstrap err;
    add(tox, host, port, dht_id, &err);
    free(host);
    CHECK_ERROR(
        env, err, Tox_Err_Bootstrap, TOX_ERR_BOOTSTRAP_, tox_err_bootstrap_to_string, function);
    return NULL;
}

static bool bootstrap(
    Tox *tox, const char *host, Tox_Port port, const uint8_t *dht_id, Tox_Err_Bootstrap *error)
{
    return tox_bootstrap(tox, host, port, dht_id, error);
}

static bool add_tcp_relay(
    Tox *tox, const char *host, Tox_Port port, const uint8_t *dht_id, Tox_Err_Bootstrap *error)
{
    return tox_add_tcp_relay(tox, host, port, dht_id, error);
}

static napi_value js_tox_bootstrap(napi_env env, napi_callback_info info)
{
    return add_node(env, info, "tox_bootstrap", bootstrap);
}

static napi_value js_tox_add_tcp_relay(napi_env env, napi_callback_info info)
{
    return add_node(env, info, "tox_add_tcp_relay", add_tcp_relay);
}

static napi_value js_tox_iteration_interval(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    return c.ok ? make_u32(env, tox_iteration_interval(tox)) : NULL;
}

static napi_value js_tox_self_get_address(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    Tox_Address address;

    if (!c.ok) {
        return NULL;
    }

    tox_self_get_address(tox, address);
    return make_bytes(env, address, sizeof(address));
}

static napi_value js_tox_self_get_public_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    Tox_Public_Key public_key;

    if (!c.ok) {
        return NULL;
    }

    tox_self_get_public_key(tox, public_key);
    return make_bytes(env, public_key, sizeof(public_key));
}

static napi_value js_tox_self_get_secret_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    Tox_Secret_Key secret_key;

    if (!c.ok) {
        return NULL;
    }

    tox_self_get_secret_key(tox, secret_key);
    napi_value result = make_bytes(env, secret_key, sizeof(secret_key));
    memset(secret_key, 0, sizeof(secret_key));
    return result;
}

static napi_value js_tox_self_get_dht_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    Tox_Dht_Id dht_id;

    if (!c.ok) {
        return NULL;
    }

    tox_self_get_dht_id(tox, dht_id);
    return make_bytes(env, dht_id, sizeof(dht_id));
}

static napi_value js_tox_self_get_nospam(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    return c.ok ? make_u32(env, tox_self_get_nospam(tox)) : NULL;
}

static napi_value js_tox_self_set_nospam(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const uint32_t nospam = arg_u32(&c, "nospam");

    if (c.ok) {
        tox_self_set_nospam(tox, nospam);
    }

    return NULL;
}

static napi_value js_tox_self_set_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    size_t length;
    const uint8_t *name = arg_bytes(&c, "name", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Set_Info err;
    tox_self_set_name(tox, name, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Set_Info, TOX_ERR_SET_INFO_, tox_err_set_info_to_string,
        "tox_self_set_name");
    return NULL;
}

static napi_value js_tox_self_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    napi_value result = new_bytes(env, tox_self_get_name_size(tox), &data);

    if (result != NULL) {
        tox_self_get_name(tox, data);
    }

    return result;
}

static napi_value js_tox_self_set_status_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    size_t length;
    const uint8_t *status_message = arg_bytes(&c, "status_message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Set_Info err;
    tox_self_set_status_message(tox, status_message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Set_Info, TOX_ERR_SET_INFO_, tox_err_set_info_to_string,
        "tox_self_set_status_message");
    return NULL;
}

static napi_value js_tox_self_get_status_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    napi_value result = new_bytes(env, tox_self_get_status_message_size(tox), &data);

    if (result != NULL) {
        tox_self_get_status_message(tox, data);
    }

    return result;
}

static napi_value js_tox_self_set_status(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_User_Status status = arg_user_status(&c);

    if (c.ok) {
        tox_self_set_status(tox, status);
    }

    return NULL;
}

static napi_value js_tox_self_get_status(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);
    return c.ok
        ? make_enum(env, tox_user_status_to_string(tox_self_get_status(tox)), "TOX_USER_STATUS_")
        : NULL;
}

static napi_value js_tox_self_get_udp_port(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Get_Port err;
    const Tox_Port port = tox_self_get_udp_port(tox, &err);
    CHECK_ERROR(env, err, Tox_Err_Get_Port, TOX_ERR_GET_PORT_, tox_err_get_port_to_string,
        "tox_self_get_udp_port");
    return make_u32(env, port);
}

static napi_value js_tox_self_get_tcp_port(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Get_Port err;
    const Tox_Port port = tox_self_get_tcp_port(tox, &err);
    CHECK_ERROR(env, err, Tox_Err_Get_Port, TOX_ERR_GET_PORT_, tox_err_get_port_to_string,
        "tox_self_get_tcp_port");
    return make_u32(env, port);
}

bool define_tox(napi_env env, napi_value exports)
{
    /* TODO(iphydf): Toxcore renames `tox_hash_length` and `tox_file_id_length`
     * to `*_size`, and `tox_max_custom_packet_size` and
     * `tox_group_max_password_size` to `*_length`. */
    const Constant constants[] = {
        {"PUBLIC_KEY_SIZE", tox_public_key_size()},
        {"SECRET_KEY_SIZE", tox_secret_key_size()},
        {"DHT_ID_SIZE", tox_dht_id_size()},
        {"CONFERENCE_ID_SIZE", tox_conference_id_size()},
        {"NOSPAM_SIZE", tox_nospam_size()},
        {"ADDRESS_SIZE", tox_address_size()},
        {"HASH_SIZE", tox_hash_length()},
        {"FILE_ID_SIZE", tox_file_id_length()},
        {"GROUP_CHAT_ID_SIZE", tox_group_chat_id_size()},
        {"GROUP_PEER_PUBLIC_KEY_SIZE", tox_group_peer_public_key_size()},
        {"MAX_NAME_LENGTH", tox_max_name_length()},
        {"MAX_STATUS_MESSAGE_LENGTH", tox_max_status_message_length()},
        {"MAX_FRIEND_REQUEST_LENGTH", tox_max_friend_request_length()},
        {"MAX_MESSAGE_LENGTH", tox_max_message_length()},
        {"MAX_CUSTOM_PACKET_LENGTH", tox_max_custom_packet_size()},
        {"MAX_FILENAME_LENGTH", tox_max_filename_length()},
        {"MAX_HOSTNAME_LENGTH", tox_max_hostname_length()},
        {"GROUP_MAX_TOPIC_LENGTH", tox_group_max_topic_length()},
        {"GROUP_MAX_PART_LENGTH", tox_group_max_part_length()},
        {"GROUP_MAX_MESSAGE_LENGTH", tox_group_max_message_length()},
        {"GROUP_MAX_CUSTOM_LOSSY_PACKET_LENGTH", tox_group_max_custom_lossy_packet_length()},
        {"GROUP_MAX_CUSTOM_LOSSLESS_PACKET_LENGTH", tox_group_max_custom_lossless_packet_length()},
        {"GROUP_MAX_GROUP_NAME_LENGTH", tox_group_max_group_name_length()},
        {"GROUP_MAX_PASSWORD_LENGTH", tox_group_max_password_size()},
    };
    const napi_property_descriptor functions[] = {
        FUNCTION(tox_new),
        FUNCTION(tox_kill),
        FUNCTION(tox_get_savedata),
        FUNCTION(tox_bootstrap),
        FUNCTION(tox_add_tcp_relay),
        FUNCTION(tox_iteration_interval),
        FUNCTION(tox_self_get_address),
        FUNCTION(tox_self_get_public_key),
        FUNCTION(tox_self_get_secret_key),
        FUNCTION(tox_self_get_dht_id),
        FUNCTION(tox_self_get_nospam),
        FUNCTION(tox_self_set_nospam),
        FUNCTION(tox_self_set_name),
        FUNCTION(tox_self_get_name),
        FUNCTION(tox_self_set_status_message),
        FUNCTION(tox_self_get_status_message),
        FUNCTION(tox_self_set_status),
        FUNCTION(tox_self_get_status),
        FUNCTION(tox_self_get_udp_port),
        FUNCTION(tox_self_get_tcp_port),
    };
    return set_property(env, exports, "constants",
               make_constants(env, constants, sizeof(constants) / sizeof(constants[0])))
        && define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
