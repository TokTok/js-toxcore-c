/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdio.h>
#include <tox/tox_event.h>
#include <tox/tox_events.h>

#include "addon.h"

/* Field setters for events. They return false if they threw. */

static bool set_u32(napi_env env, napi_value object, const char *name, uint32_t value)
{
    return set_property(env, object, name, make_u32(env, value));
}

static bool set_bytes(
    napi_env env, napi_value object, const char *name, const uint8_t *bytes, size_t length)
{
    return set_property(env, object, name, make_bytes(env, bytes, length));
}

static bool set_enum(
    napi_env env, napi_value object, const char *name, const char *value, const char *prefix)
{
    return set_property(env, object, name, make_enum(env, value, prefix));
}

static bool set_friend(napi_env env, napi_value object, uint32_t number, const uint8_t *key)
{
    return set_u32(env, object, "friend_number", number)
        && set_bytes(env, object, "friend_public_key", key, TOX_PUBLIC_KEY_SIZE);
}

static bool set_file(napi_env env, napi_value object, uint32_t number, uint64_t serial)
{
    return set_u32(env, object, "file_number", number)
        && set_property(env, object, "file_serial", make_u64(env, serial));
}

static bool set_conference(napi_env env, napi_value object, uint32_t number, const uint8_t *id)
{
    return set_u32(env, object, "conference_number", number)
        && set_bytes(env, object, "conference_id", id, TOX_CONFERENCE_ID_SIZE);
}

static bool set_conference_peer(
    napi_env env, napi_value object, uint32_t number, const uint8_t *key)
{
    return set_u32(env, object, "peer_number", number)
        && set_bytes(env, object, "peer_public_key", key, TOX_PUBLIC_KEY_SIZE);
}

static bool set_group(napi_env env, napi_value object, uint32_t number, const uint8_t *chat_id)
{
    return set_u32(env, object, "group_number", number)
        && set_bytes(env, object, "group_chat_id", chat_id, TOX_GROUP_CHAT_ID_SIZE);
}

/* Set a group peer's id and key as `<name>_id` and `<name>_public_key`. */
static bool set_group_peer(
    napi_env env, napi_value object, const char *name, uint32_t id, const uint8_t *key)
{
    char id_name[32];
    char key_name[32];
    snprintf(id_name, sizeof(id_name), "%s_id", name);
    snprintf(key_name, sizeof(key_name), "%s_public_key", name);
    return set_u32(env, object, id_name, id)
        && set_bytes(env, object, key_name, key, TOX_PUBLIC_KEY_SIZE);
}

static bool set_message_type(
    napi_env env, napi_value object, const char *name, Tox_Message_Type type)
{
    return set_enum(env, object, name, tox_message_type_to_string(type), "TOX_MESSAGE_TYPE_");
}

static bool set_friend_event(napi_env env, napi_value object, const Tox_Event *event)
{
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_TYPE_SELF_CONNECTION_STATUS: {
        const Tox_Event_Self_Connection_Status *e = tox_event_get_self_connection_status(event);
        return set_enum(env, object, "connection_status",
            tox_connection_to_string(tox_event_self_connection_status_get_connection_status(e)),
            "TOX_CONNECTION_");
    }

    case TOX_EVENT_TYPE_FRIEND_REQUEST: {
        const Tox_Event_Friend_Request *e = tox_event_get_friend_request(event);
        return set_bytes(env, object, "public_key", tox_event_friend_request_get_public_key(e),
                   TOX_PUBLIC_KEY_SIZE)
            && set_bytes(env, object, "message", tox_event_friend_request_get_message(e),
                tox_event_friend_request_get_message_length(e));
    }

    case TOX_EVENT_TYPE_FRIEND_CONNECTION_STATUS: {
        const Tox_Event_Friend_Connection_Status *e = tox_event_get_friend_connection_status(event);
        return set_friend(env, object, tox_event_friend_connection_status_get_friend_number(e),
                   tox_event_friend_connection_status_get_friend_public_key(e))
            && set_enum(env, object, "connection_status",
                tox_connection_to_string(
                    tox_event_friend_connection_status_get_connection_status(e)),
                "TOX_CONNECTION_");
    }

    case TOX_EVENT_TYPE_FRIEND_LOSSY_PACKET: {
        const Tox_Event_Friend_Lossy_Packet *e = tox_event_get_friend_lossy_packet(event);
        return set_friend(env, object, tox_event_friend_lossy_packet_get_friend_number(e),
                   tox_event_friend_lossy_packet_get_friend_public_key(e))
            && set_bytes(env, object, "data", tox_event_friend_lossy_packet_get_data(e),
                tox_event_friend_lossy_packet_get_data_length(e));
    }

    case TOX_EVENT_TYPE_FRIEND_LOSSLESS_PACKET: {
        const Tox_Event_Friend_Lossless_Packet *e = tox_event_get_friend_lossless_packet(event);
        return set_friend(env, object, tox_event_friend_lossless_packet_get_friend_number(e),
                   tox_event_friend_lossless_packet_get_friend_public_key(e))
            && set_bytes(env, object, "data", tox_event_friend_lossless_packet_get_data(e),
                tox_event_friend_lossless_packet_get_data_length(e));
    }

    case TOX_EVENT_TYPE_FRIEND_NAME: {
        const Tox_Event_Friend_Name *e = tox_event_get_friend_name(event);
        return set_friend(env, object, tox_event_friend_name_get_friend_number(e),
                   tox_event_friend_name_get_friend_public_key(e))
            && set_bytes(env, object, "name", tox_event_friend_name_get_name(e),
                tox_event_friend_name_get_name_length(e));
    }

    case TOX_EVENT_TYPE_FRIEND_STATUS: {
        const Tox_Event_Friend_Status *e = tox_event_get_friend_status(event);
        return set_friend(env, object, tox_event_friend_status_get_friend_number(e),
                   tox_event_friend_status_get_friend_public_key(e))
            && set_enum(env, object, "status",
                tox_user_status_to_string(tox_event_friend_status_get_status(e)),
                "TOX_USER_STATUS_");
    }

    case TOX_EVENT_TYPE_FRIEND_STATUS_MESSAGE: {
        const Tox_Event_Friend_Status_Message *e = tox_event_get_friend_status_message(event);
        return set_friend(env, object, tox_event_friend_status_message_get_friend_number(e),
                   tox_event_friend_status_message_get_friend_public_key(e))
            && set_bytes(env, object, "message", tox_event_friend_status_message_get_message(e),
                tox_event_friend_status_message_get_message_length(e));
    }

    case TOX_EVENT_TYPE_FRIEND_MESSAGE: {
        const Tox_Event_Friend_Message *e = tox_event_get_friend_message(event);
        return set_friend(env, object, tox_event_friend_message_get_friend_number(e),
                   tox_event_friend_message_get_friend_public_key(e))
            && set_message_type(env, object, "type", tox_event_friend_message_get_type(e))
            && set_bytes(env, object, "message", tox_event_friend_message_get_message(e),
                tox_event_friend_message_get_message_length(e));
    }

    case TOX_EVENT_TYPE_FRIEND_READ_RECEIPT: {
        const Tox_Event_Friend_Read_Receipt *e = tox_event_get_friend_read_receipt(event);
        return set_friend(env, object, tox_event_friend_read_receipt_get_friend_number(e),
                   tox_event_friend_read_receipt_get_friend_public_key(e))
            && set_u32(env, object, "message_id", tox_event_friend_read_receipt_get_message_id(e));
    }

    case TOX_EVENT_TYPE_FRIEND_TYPING: {
        const Tox_Event_Friend_Typing *e = tox_event_get_friend_typing(event);
        return set_friend(env, object, tox_event_friend_typing_get_friend_number(e),
                   tox_event_friend_typing_get_friend_public_key(e))
            && set_property(
                env, object, "typing", make_bool(env, tox_event_friend_typing_get_typing(e)));
    }

    case TOX_EVENT_TYPE_FILE_RECV: {
        const Tox_Event_File_Recv *e = tox_event_get_file_recv(event);
        return set_friend(env, object, tox_event_file_recv_get_friend_number(e),
                   tox_event_file_recv_get_friend_public_key(e))
            && set_file(env, object, tox_event_file_recv_get_file_number(e),
                tox_event_file_recv_get_file_serial(e))
            && set_u32(env, object, "kind", tox_event_file_recv_get_kind(e))
            && set_property(
                env, object, "file_size", make_u64(env, tox_event_file_recv_get_file_size(e)))
            && set_bytes(env, object, "filename", tox_event_file_recv_get_filename(e),
                tox_event_file_recv_get_filename_length(e));
    }

    case TOX_EVENT_TYPE_FILE_RECV_CONTROL: {
        const Tox_Event_File_Recv_Control *e = tox_event_get_file_recv_control(event);
        return set_friend(env, object, tox_event_file_recv_control_get_friend_number(e),
                   tox_event_file_recv_control_get_friend_public_key(e))
            && set_file(env, object, tox_event_file_recv_control_get_file_number(e),
                tox_event_file_recv_control_get_file_serial(e))
            && set_enum(env, object, "control",
                tox_file_control_to_string(tox_event_file_recv_control_get_control(e)),
                "TOX_FILE_CONTROL_");
    }

    case TOX_EVENT_TYPE_FILE_RECV_CHUNK: {
        const Tox_Event_File_Recv_Chunk *e = tox_event_get_file_recv_chunk(event);
        return set_friend(env, object, tox_event_file_recv_chunk_get_friend_number(e),
                   tox_event_file_recv_chunk_get_friend_public_key(e))
            && set_file(env, object, tox_event_file_recv_chunk_get_file_number(e),
                tox_event_file_recv_chunk_get_file_serial(e))
            && set_property(
                env, object, "position", make_u64(env, tox_event_file_recv_chunk_get_position(e)))
            && set_bytes(env, object, "data", tox_event_file_recv_chunk_get_data(e),
                tox_event_file_recv_chunk_get_data_length(e));
    }

    case TOX_EVENT_TYPE_FILE_CHUNK_REQUEST: {
        const Tox_Event_File_Chunk_Request *e = tox_event_get_file_chunk_request(event);
        return set_friend(env, object, tox_event_file_chunk_request_get_friend_number(e),
                   tox_event_file_chunk_request_get_friend_public_key(e))
            && set_file(env, object, tox_event_file_chunk_request_get_file_number(e),
                tox_event_file_chunk_request_get_file_serial(e))
            && set_property(env, object, "position",
                make_u64(env, tox_event_file_chunk_request_get_position(e)))
            && set_u32(env, object, "length", tox_event_file_chunk_request_get_length(e));
    }

    default:
        return true;
    }
}

static bool set_conference_event(napi_env env, napi_value object, const Tox_Event *event)
{
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_TYPE_CONFERENCE_INVITE: {
        const Tox_Event_Conference_Invite *e = tox_event_get_conference_invite(event);
        return set_friend(env, object, tox_event_conference_invite_get_friend_number(e),
                   tox_event_conference_invite_get_friend_public_key(e))
            && set_enum(env, object, "type",
                tox_conference_type_to_string(tox_event_conference_invite_get_type(e)),
                "TOX_CONFERENCE_TYPE_")
            && set_bytes(env, object, "cookie", tox_event_conference_invite_get_cookie(e),
                tox_event_conference_invite_get_cookie_length(e));
    }

    case TOX_EVENT_TYPE_CONFERENCE_CONNECTED: {
        const Tox_Event_Conference_Connected *e = tox_event_get_conference_connected(event);
        return set_conference(env, object, tox_event_conference_connected_get_conference_number(e),
            tox_event_conference_connected_get_conference_id(e));
    }

    case TOX_EVENT_TYPE_CONFERENCE_PEER_LIST_CHANGED: {
        const Tox_Event_Conference_Peer_List_Changed *e
            = tox_event_get_conference_peer_list_changed(event);
        return set_conference(env, object,
            tox_event_conference_peer_list_changed_get_conference_number(e),
            tox_event_conference_peer_list_changed_get_conference_id(e));
    }

    case TOX_EVENT_TYPE_CONFERENCE_PEER_NAME: {
        const Tox_Event_Conference_Peer_Name *e = tox_event_get_conference_peer_name(event);
        return set_conference(env, object, tox_event_conference_peer_name_get_conference_number(e),
                   tox_event_conference_peer_name_get_conference_id(e))
            && set_conference_peer(env, object, tox_event_conference_peer_name_get_peer_number(e),
                tox_event_conference_peer_name_get_peer_public_key(e))
            && set_bytes(env, object, "name", tox_event_conference_peer_name_get_name(e),
                tox_event_conference_peer_name_get_name_length(e));
    }

    case TOX_EVENT_TYPE_CONFERENCE_TITLE: {
        const Tox_Event_Conference_Title *e = tox_event_get_conference_title(event);
        return set_conference(env, object, tox_event_conference_title_get_conference_number(e),
                   tox_event_conference_title_get_conference_id(e))
            && set_conference_peer(env, object, tox_event_conference_title_get_peer_number(e),
                tox_event_conference_title_get_peer_public_key(e))
            && set_bytes(env, object, "title", tox_event_conference_title_get_title(e),
                tox_event_conference_title_get_title_length(e));
    }

    case TOX_EVENT_TYPE_CONFERENCE_MESSAGE: {
        const Tox_Event_Conference_Message *e = tox_event_get_conference_message(event);
        return set_conference(env, object, tox_event_conference_message_get_conference_number(e),
                   tox_event_conference_message_get_conference_id(e))
            && set_conference_peer(env, object, tox_event_conference_message_get_peer_number(e),
                tox_event_conference_message_get_peer_public_key(e))
            && set_message_type(env, object, "type", tox_event_conference_message_get_type(e))
            && set_bytes(env, object, "message", tox_event_conference_message_get_message(e),
                tox_event_conference_message_get_message_length(e));
    }

    default:
        return true;
    }
}

static bool set_group_event(napi_env env, napi_value object, const Tox_Event *event)
{
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_TYPE_GROUP_PEER_NAME: {
        const Tox_Event_Group_Peer_Name *e = tox_event_get_group_peer_name(event);
        return set_group(env, object, tox_event_group_peer_name_get_group_number(e),
                   tox_event_group_peer_name_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_peer_name_get_peer_id(e),
                tox_event_group_peer_name_get_peer_public_key(e))
            && set_bytes(env, object, "name", tox_event_group_peer_name_get_name(e),
                tox_event_group_peer_name_get_name_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_PEER_STATUS: {
        const Tox_Event_Group_Peer_Status *e = tox_event_get_group_peer_status(event);
        return set_group(env, object, tox_event_group_peer_status_get_group_number(e),
                   tox_event_group_peer_status_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_peer_status_get_peer_id(e),
                tox_event_group_peer_status_get_peer_public_key(e))
            && set_enum(env, object, "status",
                tox_user_status_to_string(tox_event_group_peer_status_get_status(e)),
                "TOX_USER_STATUS_");
    }

    case TOX_EVENT_TYPE_GROUP_TOPIC: {
        const Tox_Event_Group_Topic *e = tox_event_get_group_topic(event);
        return set_group(env, object, tox_event_group_topic_get_group_number(e),
                   tox_event_group_topic_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_topic_get_peer_id(e),
                tox_event_group_topic_get_peer_public_key(e))
            && set_bytes(env, object, "topic", tox_event_group_topic_get_topic(e),
                tox_event_group_topic_get_topic_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_PRIVACY_STATE: {
        const Tox_Event_Group_Privacy_State *e = tox_event_get_group_privacy_state(event);
        return set_group(env, object, tox_event_group_privacy_state_get_group_number(e),
                   tox_event_group_privacy_state_get_group_chat_id(e))
            && set_enum(env, object, "privacy_state",
                tox_group_privacy_state_to_string(
                    tox_event_group_privacy_state_get_privacy_state(e)),
                "TOX_GROUP_PRIVACY_STATE_");
    }

    case TOX_EVENT_TYPE_GROUP_VOICE_STATE: {
        const Tox_Event_Group_Voice_State *e = tox_event_get_group_voice_state(event);
        return set_group(env, object, tox_event_group_voice_state_get_group_number(e),
                   tox_event_group_voice_state_get_group_chat_id(e))
            && set_enum(env, object, "voice_state",
                tox_group_voice_state_to_string(tox_event_group_voice_state_get_voice_state(e)),
                "TOX_GROUP_VOICE_STATE_");
    }

    case TOX_EVENT_TYPE_GROUP_TOPIC_LOCK: {
        const Tox_Event_Group_Topic_Lock *e = tox_event_get_group_topic_lock(event);
        return set_group(env, object, tox_event_group_topic_lock_get_group_number(e),
                   tox_event_group_topic_lock_get_group_chat_id(e))
            && set_enum(env, object, "topic_lock",
                tox_group_topic_lock_to_string(tox_event_group_topic_lock_get_topic_lock(e)),
                "TOX_GROUP_TOPIC_LOCK_");
    }

    case TOX_EVENT_TYPE_GROUP_PEER_LIMIT: {
        const Tox_Event_Group_Peer_Limit *e = tox_event_get_group_peer_limit(event);
        return set_group(env, object, tox_event_group_peer_limit_get_group_number(e),
                   tox_event_group_peer_limit_get_group_chat_id(e))
            && set_u32(env, object, "peer_limit", tox_event_group_peer_limit_get_peer_limit(e));
    }

    case TOX_EVENT_TYPE_GROUP_PASSWORD: {
        const Tox_Event_Group_Password *e = tox_event_get_group_password(event);
        return set_group(env, object, tox_event_group_password_get_group_number(e),
                   tox_event_group_password_get_group_chat_id(e))
            && set_bytes(env, object, "password", tox_event_group_password_get_password(e),
                tox_event_group_password_get_password_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_MESSAGE: {
        const Tox_Event_Group_Message *e = tox_event_get_group_message(event);
        return set_group(env, object, tox_event_group_message_get_group_number(e),
                   tox_event_group_message_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_message_get_peer_id(e),
                tox_event_group_message_get_peer_public_key(e))
            && set_message_type(
                env, object, "message_type", tox_event_group_message_get_message_type(e))
            && set_bytes(env, object, "message", tox_event_group_message_get_message(e),
                tox_event_group_message_get_message_length(e))
            && set_u32(env, object, "message_id", tox_event_group_message_get_message_id(e));
    }

    case TOX_EVENT_TYPE_GROUP_PRIVATE_MESSAGE: {
        const Tox_Event_Group_Private_Message *e = tox_event_get_group_private_message(event);
        return set_group(env, object, tox_event_group_private_message_get_group_number(e),
                   tox_event_group_private_message_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_private_message_get_peer_id(e),
                tox_event_group_private_message_get_peer_public_key(e))
            && set_message_type(
                env, object, "message_type", tox_event_group_private_message_get_message_type(e))
            && set_bytes(env, object, "message", tox_event_group_private_message_get_message(e),
                tox_event_group_private_message_get_message_length(e))
            && set_u32(
                env, object, "message_id", tox_event_group_private_message_get_message_id(e));
    }

    case TOX_EVENT_TYPE_GROUP_CUSTOM_PACKET: {
        const Tox_Event_Group_Custom_Packet *e = tox_event_get_group_custom_packet(event);
        return set_group(env, object, tox_event_group_custom_packet_get_group_number(e),
                   tox_event_group_custom_packet_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_custom_packet_get_peer_id(e),
                tox_event_group_custom_packet_get_peer_public_key(e))
            && set_bytes(env, object, "data", tox_event_group_custom_packet_get_data(e),
                tox_event_group_custom_packet_get_data_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_CUSTOM_PRIVATE_PACKET: {
        const Tox_Event_Group_Custom_Private_Packet *e
            = tox_event_get_group_custom_private_packet(event);
        return set_group(env, object, tox_event_group_custom_private_packet_get_group_number(e),
                   tox_event_group_custom_private_packet_get_group_chat_id(e))
            && set_group_peer(env, object, "peer",
                tox_event_group_custom_private_packet_get_peer_id(e),
                tox_event_group_custom_private_packet_get_peer_public_key(e))
            && set_bytes(env, object, "data", tox_event_group_custom_private_packet_get_data(e),
                tox_event_group_custom_private_packet_get_data_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_INVITE: {
        const Tox_Event_Group_Invite *e = tox_event_get_group_invite(event);
        return set_friend(env, object, tox_event_group_invite_get_friend_number(e),
                   tox_event_group_invite_get_friend_public_key(e))
            && set_bytes(env, object, "invite_data", tox_event_group_invite_get_invite_data(e),
                tox_event_group_invite_get_invite_data_length(e))
            && set_bytes(env, object, "group_name", tox_event_group_invite_get_group_name(e),
                tox_event_group_invite_get_group_name_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_PEER_JOIN: {
        const Tox_Event_Group_Peer_Join *e = tox_event_get_group_peer_join(event);
        return set_group(env, object, tox_event_group_peer_join_get_group_number(e),
                   tox_event_group_peer_join_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_peer_join_get_peer_id(e),
                tox_event_group_peer_join_get_peer_public_key(e));
    }

    case TOX_EVENT_TYPE_GROUP_PEER_EXIT: {
        const Tox_Event_Group_Peer_Exit *e = tox_event_get_group_peer_exit(event);
        return set_group(env, object, tox_event_group_peer_exit_get_group_number(e),
                   tox_event_group_peer_exit_get_group_chat_id(e))
            && set_group_peer(env, object, "peer", tox_event_group_peer_exit_get_peer_id(e),
                tox_event_group_peer_exit_get_peer_public_key(e))
            && set_enum(env, object, "exit_type",
                tox_group_exit_type_to_string(tox_event_group_peer_exit_get_exit_type(e)),
                "TOX_GROUP_EXIT_TYPE_")
            && set_bytes(env, object, "name", tox_event_group_peer_exit_get_name(e),
                tox_event_group_peer_exit_get_name_length(e))
            && set_bytes(env, object, "part_message", tox_event_group_peer_exit_get_part_message(e),
                tox_event_group_peer_exit_get_part_message_length(e));
    }

    case TOX_EVENT_TYPE_GROUP_SELF_JOIN: {
        const Tox_Event_Group_Self_Join *e = tox_event_get_group_self_join(event);
        return set_group(env, object, tox_event_group_self_join_get_group_number(e),
            tox_event_group_self_join_get_group_chat_id(e));
    }

    case TOX_EVENT_TYPE_GROUP_JOIN_FAIL: {
        const Tox_Event_Group_Join_Fail *e = tox_event_get_group_join_fail(event);
        return set_group(env, object, tox_event_group_join_fail_get_group_number(e),
                   tox_event_group_join_fail_get_group_chat_id(e))
            && set_enum(env, object, "fail_type",
                tox_group_join_fail_to_string(tox_event_group_join_fail_get_fail_type(e)),
                "TOX_GROUP_JOIN_FAIL_");
    }

    case TOX_EVENT_TYPE_GROUP_MODERATION: {
        const Tox_Event_Group_Moderation *e = tox_event_get_group_moderation(event);
        return set_group(env, object, tox_event_group_moderation_get_group_number(e),
                   tox_event_group_moderation_get_group_chat_id(e))
            && set_group_peer(env, object, "source_peer",
                tox_event_group_moderation_get_source_peer_id(e),
                tox_event_group_moderation_get_source_peer_public_key(e))
            && set_group_peer(env, object, "target_peer",
                tox_event_group_moderation_get_target_peer_id(e),
                tox_event_group_moderation_get_target_peer_public_key(e))
            && set_enum(env, object, "mod_type",
                tox_group_mod_event_to_string(tox_event_group_moderation_get_mod_type(e)),
                "TOX_GROUP_MOD_EVENT_");
    }

    default:
        return true;
    }
}

/* Copy an event into an object with the names of the C getters. Events this
 * addon doesn't know yet get only the `event` field. */
static napi_value make_event(napi_env env, const Tox_Event *event)
{
    napi_value object;

    if (napi_create_object(env, &object) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    const bool ok = set_enum(env, object, "event",
                        tox_event_type_to_string(tox_event_get_type(event)), "TOX_EVENT_TYPE_")
        && set_friend_event(env, object, event) && set_conference_event(env, object, event)
        && set_group_event(env, object, event);
    return ok ? object : NULL;
}

static napi_value js_tox_events_iterate(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Tox *tox = arg_tox(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_Events_Iterate err;
    Tox_Events *events = tox_events_iterate(tox, NULL, &err);

    if (err != TOX_ERR_EVENTS_ITERATE_OK) {
        tox_events_free(events);
        return throw_tox_error(env, "Tox_Err_Events_Iterate", "tox_events_iterate",
            tox_err_events_iterate_to_string(err) + strlen("TOX_ERR_EVENTS_ITERATE_"));
    }

    const uint32_t size = tox_events_get_size(events);
    napi_value list;

    if (napi_create_array_with_length(env, size, &list) != napi_ok) {
        tox_events_free(events);
        throw_last_error(env);
        return NULL;
    }

    for (uint32_t i = 0; i < size; ++i) {
        napi_value event = make_event(env, tox_events_get(events, i));

        if (event == NULL || napi_set_element(env, list, i, event) != napi_ok) {
            tox_events_free(events);
            throw_last_error(env);
            return NULL;
        }
    }

    tox_events_free(events);
    return list;
}

bool define_events(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {FUNCTION(tox_events_iterate)};
    return define_functions(env, exports, functions, 1);
}
