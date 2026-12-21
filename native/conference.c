/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdlib.h>

#include "addon.h"

static napi_value js_tox_conference_new(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_New err;
    const Tox_Conference_Number conference_number = tox_conference_new(tox, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_New, TOX_ERR_CONFERENCE_NEW_,
        tox_err_conference_new_to_string, "tox_conference_new");
    return make_u32(env, conference_number);
}

static napi_value js_tox_conference_delete(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Instance *instance = arg_live_instance(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Delete err;
    tox_conference_delete(instance->tox, conference_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Delete, TOX_ERR_CONFERENCE_DELETE_,
        tox_err_conference_delete_to_string, "tox_conference_delete");
    /* TODO(iphydf): Remove with `Keys`. */
    forget_conference_keys(instance, conference_number);
    return NULL;
}

static napi_value js_tox_conference_peer_count(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    const uint32_t count = tox_conference_peer_count(tox, conference_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_peer_count");
    return make_u32(env, count);
}

static napi_value js_tox_conference_peer_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Conference_Peer_Number peer_number = arg_u32(&c, "peer_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    const size_t size
        = tox_conference_peer_get_name_size(tox, conference_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_peer_get_name");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_conference_peer_get_name(tox, conference_number, peer_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
            tox_err_conference_peer_query_to_string, "tox_conference_peer_get_name");
    }

    return result;
}

static napi_value js_tox_conference_peer_get_public_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Conference_Peer_Number peer_number = arg_u32(&c, "peer_number");
    Tox_Public_Key public_key;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    tox_conference_peer_get_public_key(tox, conference_number, peer_number, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_peer_get_public_key");
    return make_bytes(env, public_key, sizeof(public_key));
}

static napi_value js_tox_conference_peer_number_is_ours(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Conference_Peer_Number peer_number = arg_u32(&c, "peer_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    const bool ours = tox_conference_peer_number_is_ours(tox, conference_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_peer_number_is_ours");
    return make_bool(env, ours);
}

static napi_value js_tox_conference_offline_peer_count(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    const uint32_t count = tox_conference_offline_peer_count(tox, conference_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_offline_peer_count");
    return make_u32(env, count);
}

static napi_value js_tox_conference_offline_peer_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Conference_Offline_Peer_Number offline_peer_number
        = arg_u32(&c, "offline_peer_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    const size_t size = tox_conference_offline_peer_get_name_size(
        tox, conference_number, offline_peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_offline_peer_get_name");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_conference_offline_peer_get_name(
            tox, conference_number, offline_peer_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
            tox_err_conference_peer_query_to_string, "tox_conference_offline_peer_get_name");
    }

    return result;
}

static napi_value js_tox_conference_offline_peer_get_public_key(
    napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Conference_Offline_Peer_Number offline_peer_number
        = arg_u32(&c, "offline_peer_number");
    Tox_Public_Key public_key;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    tox_conference_offline_peer_get_public_key(
        tox, conference_number, offline_peer_number, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_offline_peer_get_public_key");
    return make_bytes(env, public_key, sizeof(public_key));
}

static napi_value js_tox_conference_offline_peer_get_last_active(
    napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Conference_Offline_Peer_Number offline_peer_number
        = arg_u32(&c, "offline_peer_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Peer_Query err;
    const uint64_t last_active = tox_conference_offline_peer_get_last_active(
        tox, conference_number, offline_peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Peer_Query, TOX_ERR_CONFERENCE_PEER_QUERY_,
        tox_err_conference_peer_query_to_string, "tox_conference_offline_peer_get_last_active");
    return make_u64(env, last_active);
}

static napi_value js_tox_conference_set_max_offline(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const uint32_t max_offline = arg_u32(&c, "max_offline");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Set_Max_Offline err;
    tox_conference_set_max_offline(tox, conference_number, max_offline, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Set_Max_Offline, TOX_ERR_CONFERENCE_SET_MAX_OFFLINE_,
        tox_err_conference_set_max_offline_to_string, "tox_conference_set_max_offline");
    return NULL;
}

static napi_value js_tox_conference_invite(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Invite err;
    tox_conference_invite(tox, friend_number, conference_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Invite, TOX_ERR_CONFERENCE_INVITE_,
        tox_err_conference_invite_to_string, "tox_conference_invite");
    return NULL;
}

static napi_value js_tox_conference_join(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    size_t length;
    const uint8_t *cookie = arg_bytes(&c, "cookie", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Join err;
    const Tox_Conference_Number conference_number
        = tox_conference_join(tox, friend_number, cookie, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Join, TOX_ERR_CONFERENCE_JOIN_,
        tox_err_conference_join_to_string, "tox_conference_join");
    return make_u32(env, conference_number);
}

static napi_value js_tox_conference_send_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    const Tox_Message_Type type = arg_message_type(&c);
    size_t length;
    const uint8_t *message = arg_bytes(&c, "message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Send_Message err;
    tox_conference_send_message(tox, conference_number, type, message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Send_Message, TOX_ERR_CONFERENCE_SEND_MESSAGE_,
        tox_err_conference_send_message_to_string, "tox_conference_send_message");
    return NULL;
}

static napi_value js_tox_conference_get_title(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Title err;
    const size_t size = tox_conference_get_title_size(tox, conference_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Title, TOX_ERR_CONFERENCE_TITLE_,
        tox_err_conference_title_to_string, "tox_conference_get_title");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_conference_get_title(tox, conference_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Conference_Title, TOX_ERR_CONFERENCE_TITLE_,
            tox_err_conference_title_to_string, "tox_conference_get_title");
    }

    return result;
}

static napi_value js_tox_conference_set_title(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    size_t length;
    const uint8_t *title = arg_bytes(&c, "title", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Title err;
    tox_conference_set_title(tox, conference_number, title, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Title, TOX_ERR_CONFERENCE_TITLE_,
        tox_err_conference_title_to_string, "tox_conference_set_title");
    return NULL;
}

static napi_value js_tox_conference_get_chatlist(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    const size_t count = tox_conference_get_chatlist_size(tox);
    Tox_Conference_Number *numbers
        = (Tox_Conference_Number *)calloc(count + 1, sizeof(Tox_Conference_Number));

    if (numbers == NULL) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    tox_conference_get_chatlist(tox, numbers);
    napi_value result = make_u32_list(env, numbers, count);
    free(numbers);
    return result;
}

static napi_value js_tox_conference_get_type(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_Get_Type err;
    const Tox_Conference_Type type = tox_conference_get_type(tox, conference_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_Get_Type, TOX_ERR_CONFERENCE_GET_TYPE_,
        tox_err_conference_get_type_to_string, "tox_conference_get_type");
    return make_enum(env, tox_conference_type_to_string(type), "TOX_CONFERENCE_TYPE_");
}

/* The id, or undefined if there's no such conference. */
static napi_value js_tox_conference_get_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Conference_Number conference_number = arg_u32(&c, "conference_number");
    Tox_Conference_Id id;

    if (!c.ok || !tox_conference_get_id(tox, conference_number, id)) {
        return NULL;
    }

    return make_bytes(env, id, sizeof(id));
}

static napi_value js_tox_conference_by_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const uint8_t *id = arg_fixed(&c, "id", TOX_CONFERENCE_ID_SIZE);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Conference_By_Id err;
    const Tox_Conference_Number conference_number = tox_conference_by_id(tox, id, &err);
    CHECK_ERROR(env, err, Tox_Err_Conference_By_Id, TOX_ERR_CONFERENCE_BY_ID_,
        tox_err_conference_by_id_to_string, "tox_conference_by_id");
    return make_u32(env, conference_number);
}

bool define_conference(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {
        FUNCTION(tox_conference_new),
        FUNCTION(tox_conference_delete),
        FUNCTION(tox_conference_peer_count),
        FUNCTION(tox_conference_peer_get_name),
        FUNCTION(tox_conference_peer_get_public_key),
        FUNCTION(tox_conference_peer_number_is_ours),
        FUNCTION(tox_conference_offline_peer_count),
        FUNCTION(tox_conference_offline_peer_get_name),
        FUNCTION(tox_conference_offline_peer_get_public_key),
        FUNCTION(tox_conference_offline_peer_get_last_active),
        FUNCTION(tox_conference_set_max_offline),
        FUNCTION(tox_conference_invite),
        FUNCTION(tox_conference_join),
        FUNCTION(tox_conference_send_message),
        FUNCTION(tox_conference_get_title),
        FUNCTION(tox_conference_set_title),
        FUNCTION(tox_conference_get_chatlist),
        FUNCTION(tox_conference_get_type),
        FUNCTION(tox_conference_get_id),
        FUNCTION(tox_conference_by_id),
    };
    return define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
