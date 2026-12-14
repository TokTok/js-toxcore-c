/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdlib.h>

#include "addon.h"

static napi_value js_tox_friend_add(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const uint8_t *address = arg_fixed(&c, "address", TOX_ADDRESS_SIZE);
    size_t length;
    const uint8_t *message = arg_bytes(&c, "message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Add err;
    const Tox_Friend_Number friend_number = tox_friend_add(tox, address, message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Add, TOX_ERR_FRIEND_ADD_, tox_err_friend_add_to_string,
        "tox_friend_add");
    return make_u32(env, friend_number);
}

static napi_value js_tox_friend_add_norequest(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const uint8_t *public_key = arg_fixed(&c, "public_key", TOX_PUBLIC_KEY_SIZE);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Add err;
    const Tox_Friend_Number friend_number = tox_friend_add_norequest(tox, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Add, TOX_ERR_FRIEND_ADD_, tox_err_friend_add_to_string,
        "tox_friend_add_norequest");
    return make_u32(env, friend_number);
}

static napi_value js_tox_friend_by_public_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const uint8_t *public_key = arg_fixed(&c, "public_key", TOX_PUBLIC_KEY_SIZE);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_By_Public_Key err;
    const Tox_Friend_Number friend_number = tox_friend_by_public_key(tox, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_By_Public_Key, TOX_ERR_FRIEND_BY_PUBLIC_KEY_,
        tox_err_friend_by_public_key_to_string, "tox_friend_by_public_key");
    return make_u32(env, friend_number);
}

static napi_value js_tox_friend_delete(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Delete err;
    tox_friend_delete(tox, friend_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Delete, TOX_ERR_FRIEND_DELETE_,
        tox_err_friend_delete_to_string, "tox_friend_delete");
    return NULL;
}

static napi_value js_tox_friend_exists(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    return c.ok ? make_bool(env, tox_friend_exists(tox, friend_number)) : NULL;
}

static napi_value js_tox_friend_get_public_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    Tox_Public_Key public_key;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Get_Public_Key err;
    tox_friend_get_public_key(tox, friend_number, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Get_Public_Key, TOX_ERR_FRIEND_GET_PUBLIC_KEY_,
        tox_err_friend_get_public_key_to_string, "tox_friend_get_public_key");
    return make_bytes(env, public_key, sizeof(public_key));
}

static napi_value js_tox_self_get_friend_list(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    const size_t count = tox_self_get_friend_list_size(tox);
    Tox_Friend_Number *numbers = (Tox_Friend_Number *)calloc(count + 1, sizeof(Tox_Friend_Number));

    if (numbers == NULL) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    tox_self_get_friend_list(tox, numbers);
    napi_value result = make_u32_list(env, numbers, count);
    free(numbers);
    return result;
}

static napi_value js_tox_friend_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Query err;
    const size_t size = tox_friend_get_name_size(tox, friend_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Query, TOX_ERR_FRIEND_QUERY_,
        tox_err_friend_query_to_string, "tox_friend_get_name");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_friend_get_name(tox, friend_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Friend_Query, TOX_ERR_FRIEND_QUERY_,
            tox_err_friend_query_to_string, "tox_friend_get_name");
    }

    return result;
}

static napi_value js_tox_friend_get_status_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Query err;
    const size_t size = tox_friend_get_status_message_size(tox, friend_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Query, TOX_ERR_FRIEND_QUERY_,
        tox_err_friend_query_to_string, "tox_friend_get_status_message");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_friend_get_status_message(tox, friend_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Friend_Query, TOX_ERR_FRIEND_QUERY_,
            tox_err_friend_query_to_string, "tox_friend_get_status_message");
    }

    return result;
}

static napi_value js_tox_friend_get_last_online(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Get_Last_Online err;
    const uint64_t last_online = tox_friend_get_last_online(tox, friend_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Get_Last_Online, TOX_ERR_FRIEND_GET_LAST_ONLINE_,
        tox_err_friend_get_last_online_to_string, "tox_friend_get_last_online");
    return make_u64(env, last_online);
}

static napi_value js_tox_friend_send_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_Message_Type type = arg_message_type(&c);
    size_t length;
    const uint8_t *message = arg_bytes(&c, "message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Send_Message err;
    const Tox_Friend_Message_Id message_id
        = tox_friend_send_message(tox, friend_number, type, message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Send_Message, TOX_ERR_FRIEND_SEND_MESSAGE_,
        tox_err_friend_send_message_to_string, "tox_friend_send_message");
    return make_u32(env, message_id);
}

static napi_value js_tox_self_set_typing(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const bool typing = arg_bool(&c, "typing");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Set_Typing err;
    tox_self_set_typing(tox, friend_number, typing, &err);
    CHECK_ERROR(env, err, Tox_Err_Set_Typing, TOX_ERR_SET_TYPING_, tox_err_set_typing_to_string,
        "tox_self_set_typing");
    return NULL;
}

static napi_value js_tox_friend_send_lossy_packet(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    size_t length;
    const uint8_t *data = arg_bytes(&c, "data", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Custom_Packet err;
    tox_friend_send_lossy_packet(tox, friend_number, data, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Custom_Packet, TOX_ERR_FRIEND_CUSTOM_PACKET_,
        tox_err_friend_custom_packet_to_string, "tox_friend_send_lossy_packet");
    return NULL;
}

static napi_value js_tox_friend_send_lossless_packet(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    size_t length;
    const uint8_t *data = arg_bytes(&c, "data", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Friend_Custom_Packet err;
    tox_friend_send_lossless_packet(tox, friend_number, data, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Friend_Custom_Packet, TOX_ERR_FRIEND_CUSTOM_PACKET_,
        tox_err_friend_custom_packet_to_string, "tox_friend_send_lossless_packet");
    return NULL;
}

bool define_friend(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {
        FUNCTION(tox_friend_add),
        FUNCTION(tox_friend_add_norequest),
        FUNCTION(tox_friend_by_public_key),
        FUNCTION(tox_friend_delete),
        FUNCTION(tox_friend_exists),
        FUNCTION(tox_friend_get_public_key),
        FUNCTION(tox_self_get_friend_list),
        FUNCTION(tox_friend_get_name),
        FUNCTION(tox_friend_get_status_message),
        FUNCTION(tox_friend_get_last_online),
        FUNCTION(tox_friend_send_message),
        FUNCTION(tox_self_set_typing),
        FUNCTION(tox_friend_send_lossy_packet),
        FUNCTION(tox_friend_send_lossless_packet),
    };
    return define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
