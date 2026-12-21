/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdlib.h>

#include "addon.h"

static Tox_Group_Privacy_State arg_privacy_state(Call *c)
{
    static const Tox_Group_Privacy_State states[]
        = {TOX_GROUP_PRIVACY_STATE_PUBLIC, TOX_GROUP_PRIVACY_STATE_PRIVATE};
    const char *names[] = {
        tox_group_privacy_state_to_string(states[0]), tox_group_privacy_state_to_string(states[1])};
    return states[arg_enum(c, "privacy_state", "TOX_GROUP_PRIVACY_STATE_", names, 2)];
}

static Tox_Group_Topic_Lock arg_topic_lock(Call *c)
{
    static const Tox_Group_Topic_Lock locks[]
        = {TOX_GROUP_TOPIC_LOCK_ENABLED, TOX_GROUP_TOPIC_LOCK_DISABLED};
    const char *names[]
        = {tox_group_topic_lock_to_string(locks[0]), tox_group_topic_lock_to_string(locks[1])};
    return locks[arg_enum(c, "topic_lock", "TOX_GROUP_TOPIC_LOCK_", names, 2)];
}

static Tox_Group_Voice_State arg_voice_state(Call *c)
{
    static const Tox_Group_Voice_State states[] = {
        TOX_GROUP_VOICE_STATE_ALL, TOX_GROUP_VOICE_STATE_MODERATOR, TOX_GROUP_VOICE_STATE_FOUNDER};
    const char *names[] = {tox_group_voice_state_to_string(states[0]),
        tox_group_voice_state_to_string(states[1]), tox_group_voice_state_to_string(states[2])};
    return states[arg_enum(c, "voice_state", "TOX_GROUP_VOICE_STATE_", names, 3)];
}

static Tox_Group_Role arg_role(Call *c)
{
    static const Tox_Group_Role roles[] = {TOX_GROUP_ROLE_FOUNDER, TOX_GROUP_ROLE_MODERATOR,
        TOX_GROUP_ROLE_USER, TOX_GROUP_ROLE_OBSERVER};
    const char *names[] = {tox_group_role_to_string(roles[0]), tox_group_role_to_string(roles[1]),
        tox_group_role_to_string(roles[2]), tox_group_role_to_string(roles[3])};
    return roles[arg_enum(c, "role", "TOX_GROUP_ROLE_", names, 4)];
}

static napi_value js_tox_group_new(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Privacy_State privacy_state = arg_privacy_state(&c);
    size_t group_name_length;
    const uint8_t *group_name = arg_bytes(&c, "group_name", &group_name_length);
    size_t name_length;
    const uint8_t *name = arg_bytes(&c, "name", &name_length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_New err;
    const Tox_Group_Number group_number
        = tox_group_new(tox, privacy_state, group_name, group_name_length, name, name_length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_New, TOX_ERR_GROUP_NEW_, tox_err_group_new_to_string,
        "tox_group_new");
    return make_u32(env, group_number);
}

static napi_value js_tox_group_join(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const uint8_t *chat_id = arg_fixed(&c, "chat_id", TOX_GROUP_CHAT_ID_SIZE);
    size_t name_length;
    const uint8_t *name = arg_bytes(&c, "name", &name_length);
    size_t password_length;
    const uint8_t *password = arg_bytes(&c, "password", &password_length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Join err;
    const Tox_Group_Number group_number
        = tox_group_join(tox, chat_id, name, name_length, password, password_length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Join, TOX_ERR_GROUP_JOIN_, tox_err_group_join_to_string,
        "tox_group_join");
    return make_u32(env, group_number);
}

static napi_value js_tox_group_is_connected(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Is_Connected err;
    const bool connected = tox_group_is_connected(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Is_Connected, TOX_ERR_GROUP_IS_CONNECTED_,
        tox_err_group_is_connected_to_string, "tox_group_is_connected");
    return make_bool(env, connected);
}

static napi_value js_tox_group_disconnect(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Disconnect err;
    tox_group_disconnect(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Disconnect, TOX_ERR_GROUP_DISCONNECT_,
        tox_err_group_disconnect_to_string, "tox_group_disconnect");
    return NULL;
}

static napi_value js_tox_group_leave(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Instance *instance = arg_live_instance(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    size_t length;
    const uint8_t *part_message = arg_bytes(&c, "part_message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Leave err;
    tox_group_leave(instance->tox, group_number, part_message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Leave, TOX_ERR_GROUP_LEAVE_, tox_err_group_leave_to_string,
        "tox_group_leave");
    /* TODO(iphydf): Remove with `Keys`. */
    forget_group_keys(instance, group_number);
    return NULL;
}

static napi_value js_tox_group_self_set_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    size_t length;
    const uint8_t *name = arg_bytes(&c, "name", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Name_Set err;
    tox_group_self_set_name(tox, group_number, name, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Name_Set, TOX_ERR_GROUP_SELF_NAME_SET_,
        tox_err_group_self_name_set_to_string, "tox_group_self_set_name");
    return NULL;
}

static napi_value js_tox_group_self_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Query err;
    const size_t size = tox_group_self_get_name_size(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Query, TOX_ERR_GROUP_SELF_QUERY_,
        tox_err_group_self_query_to_string, "tox_group_self_get_name");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_group_self_get_name(tox, group_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Group_Self_Query, TOX_ERR_GROUP_SELF_QUERY_,
            tox_err_group_self_query_to_string, "tox_group_self_get_name");
    }

    return result;
}

static napi_value js_tox_group_self_set_status(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_User_Status status = arg_user_status(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Status_Set err;
    tox_group_self_set_status(tox, group_number, status, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Status_Set, TOX_ERR_GROUP_SELF_STATUS_SET_,
        tox_err_group_self_status_set_to_string, "tox_group_self_set_status");
    return NULL;
}

static napi_value js_tox_group_self_get_status(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Query err;
    const Tox_User_Status status = tox_group_self_get_status(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Query, TOX_ERR_GROUP_SELF_QUERY_,
        tox_err_group_self_query_to_string, "tox_group_self_get_status");
    return make_enum(env, tox_user_status_to_string(status), "TOX_USER_STATUS_");
}

static napi_value js_tox_group_self_get_role(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Query err;
    const Tox_Group_Role role = tox_group_self_get_role(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Query, TOX_ERR_GROUP_SELF_QUERY_,
        tox_err_group_self_query_to_string, "tox_group_self_get_role");
    return make_enum(env, tox_group_role_to_string(role), "TOX_GROUP_ROLE_");
}

static napi_value js_tox_group_self_get_peer_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Query err;
    const Tox_Group_Peer_Number peer_id = tox_group_self_get_peer_id(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Query, TOX_ERR_GROUP_SELF_QUERY_,
        tox_err_group_self_query_to_string, "tox_group_self_get_peer_id");
    return make_u32(env, peer_id);
}

static napi_value js_tox_group_self_get_public_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    Tox_Public_Key public_key;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Self_Query err;
    tox_group_self_get_public_key(tox, group_number, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Self_Query, TOX_ERR_GROUP_SELF_QUERY_,
        tox_err_group_self_query_to_string, "tox_group_self_get_public_key");
    return make_bytes(env, public_key, sizeof(public_key));
}

static napi_value js_tox_group_peer_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Peer_Query err;
    const size_t size = tox_group_peer_get_name_size(tox, group_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Peer_Query, TOX_ERR_GROUP_PEER_QUERY_,
        tox_err_group_peer_query_to_string, "tox_group_peer_get_name");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_group_peer_get_name(tox, group_number, peer_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Group_Peer_Query, TOX_ERR_GROUP_PEER_QUERY_,
            tox_err_group_peer_query_to_string, "tox_group_peer_get_name");
    }

    return result;
}

static napi_value js_tox_group_peer_get_status(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Peer_Query err;
    const Tox_User_Status status = tox_group_peer_get_status(tox, group_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Peer_Query, TOX_ERR_GROUP_PEER_QUERY_,
        tox_err_group_peer_query_to_string, "tox_group_peer_get_status");
    return make_enum(env, tox_user_status_to_string(status), "TOX_USER_STATUS_");
}

static napi_value js_tox_group_peer_get_role(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Peer_Query err;
    const Tox_Group_Role role = tox_group_peer_get_role(tox, group_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Peer_Query, TOX_ERR_GROUP_PEER_QUERY_,
        tox_err_group_peer_query_to_string, "tox_group_peer_get_role");
    return make_enum(env, tox_group_role_to_string(role), "TOX_GROUP_ROLE_");
}

static napi_value js_tox_group_peer_get_connection_status(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Peer_Query err;
    const Tox_Connection connection
        = tox_group_peer_get_connection_status(tox, group_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Peer_Query, TOX_ERR_GROUP_PEER_QUERY_,
        tox_err_group_peer_query_to_string, "tox_group_peer_get_connection_status");
    return make_enum(env, tox_connection_to_string(connection), "TOX_CONNECTION_");
}

static napi_value js_tox_group_peer_get_public_key(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");
    Tox_Public_Key public_key;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Peer_Query err;
    tox_group_peer_get_public_key(tox, group_number, peer_number, public_key, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Peer_Query, TOX_ERR_GROUP_PEER_QUERY_,
        tox_err_group_peer_query_to_string, "tox_group_peer_get_public_key");
    return make_bytes(env, public_key, sizeof(public_key));
}

static napi_value js_tox_group_set_topic(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    size_t length;
    const uint8_t *topic = arg_bytes(&c, "topic", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Topic_Set err;
    tox_group_set_topic(tox, group_number, topic, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Topic_Set, TOX_ERR_GROUP_TOPIC_SET_,
        tox_err_group_topic_set_to_string, "tox_group_set_topic");
    return NULL;
}

static napi_value js_tox_group_get_topic(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const size_t size = tox_group_get_topic_size(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_topic");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_group_get_topic(tox, group_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
            tox_err_group_state_query_to_string, "tox_group_get_topic");
    }

    return result;
}

static napi_value js_tox_group_get_name(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const size_t size = tox_group_get_name_size(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_name");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_group_get_name(tox, group_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
            tox_err_group_state_query_to_string, "tox_group_get_name");
    }

    return result;
}

static napi_value js_tox_group_get_password(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    uint8_t *data;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const size_t size = tox_group_get_password_size(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_password");
    napi_value result = new_bytes(env, size, &data);

    if (result != NULL) {
        tox_group_get_password(tox, group_number, data, &err);
        CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
            tox_err_group_state_query_to_string, "tox_group_get_password");
    }

    return result;
}

static napi_value js_tox_group_get_chat_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    Tox_Group_Chat_Id chat_id;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    tox_group_get_chat_id(tox, group_number, chat_id, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_chat_id");
    return make_bytes(env, chat_id, sizeof(chat_id));
}

static napi_value js_tox_group_by_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const uint8_t *chat_id = arg_fixed(&c, "chat_id", TOX_GROUP_CHAT_ID_SIZE);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_By_Id err;
    const Tox_Group_Number group_number = tox_group_by_id(tox, chat_id, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_By_Id, TOX_ERR_GROUP_BY_ID_, tox_err_group_by_id_to_string,
        "tox_group_by_id");
    return make_u32(env, group_number);
}

static napi_value js_tox_group_get_group_list(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    const size_t count = tox_group_get_group_list_size(tox);
    Tox_Group_Number *numbers = (Tox_Group_Number *)calloc(count + 1, sizeof(Tox_Group_Number));

    if (numbers == NULL) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    tox_group_get_group_list(tox, numbers);
    napi_value result = make_u32_list(env, numbers, count);
    free(numbers);
    return result;
}

static napi_value js_tox_group_get_privacy_state(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const Tox_Group_Privacy_State state = tox_group_get_privacy_state(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_privacy_state");
    return make_enum(env, tox_group_privacy_state_to_string(state), "TOX_GROUP_PRIVACY_STATE_");
}

static napi_value js_tox_group_get_voice_state(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const Tox_Group_Voice_State state = tox_group_get_voice_state(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_voice_state");
    return make_enum(env, tox_group_voice_state_to_string(state), "TOX_GROUP_VOICE_STATE_");
}

static napi_value js_tox_group_get_topic_lock(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const Tox_Group_Topic_Lock lock = tox_group_get_topic_lock(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_topic_lock");
    return make_enum(env, tox_group_topic_lock_to_string(lock), "TOX_GROUP_TOPIC_LOCK_");
}

static napi_value js_tox_group_get_peer_limit(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 2);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_State_Query err;
    const uint16_t peer_limit = tox_group_get_peer_limit(tox, group_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_State_Query, TOX_ERR_GROUP_STATE_QUERY_,
        tox_err_group_state_query_to_string, "tox_group_get_peer_limit");
    return make_u32(env, peer_limit);
}

static napi_value js_tox_group_send_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Message_Type type = arg_message_type(&c);
    size_t length;
    const uint8_t *message = arg_bytes(&c, "message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Send_Message err;
    const Tox_Group_Message_Id message_id
        = tox_group_send_message(tox, group_number, type, message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Send_Message, TOX_ERR_GROUP_SEND_MESSAGE_,
        tox_err_group_send_message_to_string, "tox_group_send_message");
    return make_u32(env, message_id);
}

static napi_value js_tox_group_send_private_message(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 5);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");
    const Tox_Message_Type type = arg_message_type(&c);
    size_t length;
    const uint8_t *message = arg_bytes(&c, "message", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Send_Private_Message err;
    const Tox_Group_Message_Id message_id = tox_group_send_private_message(
        tox, group_number, peer_number, type, message, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Send_Private_Message, TOX_ERR_GROUP_SEND_PRIVATE_MESSAGE_,
        tox_err_group_send_private_message_to_string, "tox_group_send_private_message");
    return make_u32(env, message_id);
}

static napi_value js_tox_group_send_custom_packet(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const bool lossless = arg_bool(&c, "lossless");
    size_t length;
    const uint8_t *data = arg_bytes(&c, "data", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Send_Custom_Packet err;
    tox_group_send_custom_packet(tox, group_number, lossless, data, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Send_Custom_Packet, TOX_ERR_GROUP_SEND_CUSTOM_PACKET_,
        tox_err_group_send_custom_packet_to_string, "tox_group_send_custom_packet");
    return NULL;
}

static napi_value js_tox_group_send_custom_private_packet(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 5);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");
    const bool lossless = arg_bool(&c, "lossless");
    size_t length;
    const uint8_t *data = arg_bytes(&c, "data", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Send_Custom_Private_Packet err;
    tox_group_send_custom_private_packet(
        tox, group_number, peer_number, lossless, data, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Send_Custom_Private_Packet,
        TOX_ERR_GROUP_SEND_CUSTOM_PRIVATE_PACKET_,
        tox_err_group_send_custom_private_packet_to_string, "tox_group_send_custom_private_packet");
    return NULL;
}

static napi_value js_tox_group_invite_friend(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Invite_Friend err;
    tox_group_invite_friend(tox, group_number, friend_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Invite_Friend, TOX_ERR_GROUP_INVITE_FRIEND_,
        tox_err_group_invite_friend_to_string, "tox_group_invite_friend");
    return NULL;
}

static napi_value js_tox_group_invite_accept(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 5);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    size_t invite_data_length;
    const uint8_t *invite_data = arg_bytes(&c, "invite_data", &invite_data_length);
    size_t name_length;
    const uint8_t *name = arg_bytes(&c, "name", &name_length);
    size_t password_length;
    const uint8_t *password = arg_bytes(&c, "password", &password_length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Invite_Accept err;
    const Tox_Group_Number group_number = tox_group_invite_accept(tox, friend_number, invite_data,
        invite_data_length, name, name_length, password, password_length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Invite_Accept, TOX_ERR_GROUP_INVITE_ACCEPT_,
        tox_err_group_invite_accept_to_string, "tox_group_invite_accept");
    return make_u32(env, group_number);
}

static napi_value js_tox_group_set_password(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    size_t length;
    const uint8_t *password = arg_bytes(&c, "password", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Password err;
    tox_group_set_password(tox, group_number, password, length, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Password, TOX_ERR_GROUP_SET_PASSWORD_,
        tox_err_group_set_password_to_string, "tox_group_set_password");
    return NULL;
}

static napi_value js_tox_group_set_topic_lock(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Topic_Lock topic_lock = arg_topic_lock(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Topic_Lock err;
    tox_group_set_topic_lock(tox, group_number, topic_lock, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Topic_Lock, TOX_ERR_GROUP_SET_TOPIC_LOCK_,
        tox_err_group_set_topic_lock_to_string, "tox_group_set_topic_lock");
    return NULL;
}

static napi_value js_tox_group_set_voice_state(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Voice_State voice_state = arg_voice_state(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Voice_State err;
    tox_group_set_voice_state(tox, group_number, voice_state, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Voice_State, TOX_ERR_GROUP_SET_VOICE_STATE_,
        tox_err_group_set_voice_state_to_string, "tox_group_set_voice_state");
    return NULL;
}

static napi_value js_tox_group_set_privacy_state(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Privacy_State privacy_state = arg_privacy_state(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Privacy_State err;
    tox_group_set_privacy_state(tox, group_number, privacy_state, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Privacy_State, TOX_ERR_GROUP_SET_PRIVACY_STATE_,
        tox_err_group_set_privacy_state_to_string, "tox_group_set_privacy_state");
    return NULL;
}

static napi_value js_tox_group_set_peer_limit(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const uint16_t peer_limit = arg_u16(&c, "peer_limit");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Peer_Limit err;
    tox_group_set_peer_limit(tox, group_number, peer_limit, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Peer_Limit, TOX_ERR_GROUP_SET_PEER_LIMIT_,
        tox_err_group_set_peer_limit_to_string, "tox_group_set_peer_limit");
    return NULL;
}

static napi_value js_tox_group_set_ignore(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");
    const bool ignore = arg_bool(&c, "ignore");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Ignore err;
    tox_group_set_ignore(tox, group_number, peer_number, ignore, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Ignore, TOX_ERR_GROUP_SET_IGNORE_,
        tox_err_group_set_ignore_to_string, "tox_group_set_ignore");
    return NULL;
}

static napi_value js_tox_group_set_role(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");
    const Tox_Group_Role role = arg_role(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Set_Role err;
    tox_group_set_role(tox, group_number, peer_number, role, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Set_Role, TOX_ERR_GROUP_SET_ROLE_,
        tox_err_group_set_role_to_string, "tox_group_set_role");
    return NULL;
}

static napi_value js_tox_group_kick_peer(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Group_Number group_number = arg_u32(&c, "group_number");
    const Tox_Group_Peer_Number peer_number = arg_u32(&c, "peer_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Group_Kick_Peer err;
    tox_group_kick_peer(tox, group_number, peer_number, &err);
    CHECK_ERROR(env, err, Tox_Err_Group_Kick_Peer, TOX_ERR_GROUP_KICK_PEER_,
        tox_err_group_kick_peer_to_string, "tox_group_kick_peer");
    return NULL;
}

bool define_group(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {
        FUNCTION(tox_group_new),
        FUNCTION(tox_group_join),
        FUNCTION(tox_group_is_connected),
        FUNCTION(tox_group_disconnect),
        FUNCTION(tox_group_leave),
        FUNCTION(tox_group_self_set_name),
        FUNCTION(tox_group_self_get_name),
        FUNCTION(tox_group_self_set_status),
        FUNCTION(tox_group_self_get_status),
        FUNCTION(tox_group_self_get_role),
        FUNCTION(tox_group_self_get_peer_id),
        FUNCTION(tox_group_self_get_public_key),
        FUNCTION(tox_group_peer_get_name),
        FUNCTION(tox_group_peer_get_status),
        FUNCTION(tox_group_peer_get_role),
        FUNCTION(tox_group_peer_get_connection_status),
        FUNCTION(tox_group_peer_get_public_key),
        FUNCTION(tox_group_set_topic),
        FUNCTION(tox_group_get_topic),
        FUNCTION(tox_group_get_name),
        FUNCTION(tox_group_get_password),
        FUNCTION(tox_group_get_chat_id),
        FUNCTION(tox_group_by_id),
        FUNCTION(tox_group_get_group_list),
        FUNCTION(tox_group_get_privacy_state),
        FUNCTION(tox_group_get_voice_state),
        FUNCTION(tox_group_get_topic_lock),
        FUNCTION(tox_group_get_peer_limit),
        FUNCTION(tox_group_send_message),
        FUNCTION(tox_group_send_private_message),
        FUNCTION(tox_group_send_custom_packet),
        FUNCTION(tox_group_send_custom_private_packet),
        FUNCTION(tox_group_invite_friend),
        FUNCTION(tox_group_invite_accept),
        FUNCTION(tox_group_set_password),
        FUNCTION(tox_group_set_topic_lock),
        FUNCTION(tox_group_set_voice_state),
        FUNCTION(tox_group_set_privacy_state),
        FUNCTION(tox_group_set_peer_limit),
        FUNCTION(tox_group_set_ignore),
        FUNCTION(tox_group_set_role),
        FUNCTION(tox_group_kick_peer),
    };
    return define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
