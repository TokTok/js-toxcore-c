/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdio.h>
#include <stdlib.h>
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

/* Toxcore events only carry numbers. Toxcore reports them after the
 * iteration. By then a group peer or a transfer may be gone. Conference peers
 * get new numbers when the peer list changes. We keep what we saw of these in
 * `Keys`. Friends, conferences and groups only go away when we delete
 * them. Their keys are looked up when needed.
 *
 * TODO(iphydf): Take the keys from the events and remove `Keys` once toxcore's
 * events have them, and files have serials. */

/* The key of a group peer. */
typedef struct Peer_Key {
    Tox_Group_Number group;
    Tox_Group_Peer_Number peer;
    uint8_t key[TOX_GROUP_PEER_PUBLIC_KEY_SIZE];
} Peer_Key;

/* The id of a file transfer. */
typedef struct File_Id {
    Tox_Friend_Number friend_number;
    Tox_File_Number file;
    uint8_t id[TOX_FILE_ID_LENGTH];
} File_Id;

/* Peer keys of a conference by peer number. We take them at the end of each
 * iteration that changes the peer list. */
typedef struct Conference_Peers {
    Tox_Conference_Number conference;
    uint32_t count;
    Tox_Public_Key *keys;
} Conference_Peers;

struct Keys {
    Peer_Key *peers;
    size_t peer_count;
    File_Id *files;
    size_t file_count;
    Conference_Peers *conferences;
    size_t conference_count;
};

/* Grow `*items` by one element of `size` bytes. Returns NULL if there's no
 * memory. */
static void *grow(void **items, size_t *count, size_t size)
{
    char *grown = (char *)realloc(*items, (*count + 1) * size);

    if (grown == NULL) {
        return NULL;
    }

    *items = grown;
    return grown + (*count)++ * size;
}

static Keys *keys_of(Instance *instance)
{
    if (instance->keys == NULL) {
        instance->keys = (Keys *)calloc(1, sizeof(Keys));
    }

    return instance->keys;
}

void free_keys(Instance *instance)
{
    Keys *keys = instance->keys;

    if (keys == NULL) {
        return;
    }

    for (size_t i = 0; i < keys->conference_count; ++i) {
        free(keys->conferences[i].keys);
    }

    free(keys->peers);
    free(keys->files);
    free(keys->conferences);
    free(keys);
    instance->keys = NULL;
}

static Peer_Key *find_peer(Keys *keys, Tox_Group_Number group, Tox_Group_Peer_Number peer)
{
    for (size_t i = 0; i < keys->peer_count; ++i) {
        if (keys->peers[i].group == group && keys->peers[i].peer == peer) {
            return &keys->peers[i];
        }
    }

    return NULL;
}

static bool keep_peer(
    Keys *keys, Tox_Group_Number group, Tox_Group_Peer_Number peer, const uint8_t *key)
{
    Peer_Key *entry = find_peer(keys, group, peer);

    if (entry == NULL) {
        entry = (Peer_Key *)grow((void **)&keys->peers, &keys->peer_count, sizeof(Peer_Key));

        if (entry == NULL) {
            return false;
        }

        entry->group = group;
        entry->peer = peer;
    }

    memcpy(entry->key, key, sizeof(entry->key));
    return true;
}

static void forget_peer(Keys *keys, Tox_Group_Number group, Tox_Group_Peer_Number peer)
{
    Peer_Key *entry = find_peer(keys, group, peer);

    if (entry != NULL) {
        *entry = keys->peers[--keys->peer_count];
    }
}

void forget_group_keys(Instance *instance, Tox_Group_Number group)
{
    Keys *keys = instance->keys;
    size_t i = 0;

    while (keys != NULL && i < keys->peer_count) {
        if (keys->peers[i].group == group) {
            keys->peers[i] = keys->peers[--keys->peer_count];
        } else {
            ++i;
        }
    }
}

static File_Id *find_file(Keys *keys, Tox_Friend_Number friend_number, Tox_File_Number file)
{
    for (size_t i = 0; i < keys->file_count; ++i) {
        if (keys->files[i].friend_number == friend_number && keys->files[i].file == file) {
            return &keys->files[i];
        }
    }

    return NULL;
}

bool keep_file_id(
    Instance *instance, Tox_Friend_Number friend_number, Tox_File_Number file, const uint8_t *id)
{
    Keys *keys = keys_of(instance);

    if (keys == NULL) {
        return false;
    }

    File_Id *entry = find_file(keys, friend_number, file);

    if (entry == NULL) {
        entry = (File_Id *)grow((void **)&keys->files, &keys->file_count, sizeof(File_Id));

        if (entry == NULL) {
            return false;
        }

        entry->friend_number = friend_number;
        entry->file = file;
    }

    memcpy(entry->id, id, sizeof(entry->id));
    return true;
}

static void forget_file(Keys *keys, Tox_Friend_Number friend_number, Tox_File_Number file)
{
    File_Id *entry = find_file(keys, friend_number, file);

    if (entry != NULL) {
        *entry = keys->files[--keys->file_count];
    }
}

static Conference_Peers *find_conference(Keys *keys, Tox_Conference_Number conference)
{
    for (size_t i = 0; i < keys->conference_count; ++i) {
        if (keys->conferences[i].conference == conference) {
            return &keys->conferences[i];
        }
    }

    return NULL;
}

void forget_conference_keys(Instance *instance, Tox_Conference_Number conference)
{
    Keys *keys = instance->keys;
    Conference_Peers *entry = keys == NULL ? NULL : find_conference(keys, conference);

    if (entry != NULL) {
        free(entry->keys);
        *entry = keys->conferences[--keys->conference_count];
    }
}

/* Remember the current peer keys of a conference. Returns false if there's no
 * memory. */
static bool keep_conference_peers(Tox *tox, Keys *keys, Tox_Conference_Number conference)
{
    Conference_Peers *entry = find_conference(keys, conference);

    if (entry == NULL) {
        entry = (Conference_Peers *)grow(
            (void **)&keys->conferences, &keys->conference_count, sizeof(Conference_Peers));

        if (entry == NULL) {
            return false;
        }

        entry->conference = conference;
        entry->count = 0;
        entry->keys = NULL;
    }

    const uint32_t count = tox_conference_peer_count(tox, conference, NULL);
    Tox_Public_Key *peer_keys = NULL;

    if (count > 0) {
        peer_keys = (Tox_Public_Key *)calloc(count, sizeof(Tox_Public_Key));

        if (peer_keys == NULL) {
            return false;
        }
    }

    for (uint32_t i = 0; i < count; ++i) {
        tox_conference_peer_get_public_key(tox, conference, i, peer_keys[i], NULL);
    }

    free(entry->keys);
    entry->keys = peer_keys;
    entry->count = count;
    return true;
}

/* State for converting the events of one iteration. */
typedef struct Batch {
    napi_env env;
    Instance *instance;
    Keys *keys;
    const Tox_Events *events;
    /* The event we're on. */
    uint32_t index;
} Batch;

/* Whether an event of `conference` after the one we're on changes its peer
 * list. Then the peer numbers of the event we're on are those from before the
 * iteration. */
static bool peers_change_later(const Batch *b, Tox_Conference_Number conference)
{
    const uint32_t size = tox_events_get_size(b->events);

    for (uint32_t i = b->index + 1; i < size; ++i) {
        const Tox_Event *event = tox_events_get(b->events, i);

        if (tox_event_get_type(event) == TOX_EVENT_CONFERENCE_PEER_LIST_CHANGED
            && tox_event_conference_peer_list_changed_get_conference_number(
                   tox_event_get_conference_peer_list_changed(event))
                == conference) {
            return true;
        }
    }

    return false;
}

/* The setters below return false if they threw, or if we don't know the key of
 * a number any more. The event then stays out.
 *
 * TODO(iphydf): Take the keys from the events once toxcore has them. The
 * setters then can't fail to find a key. */

static bool set_friend(Batch *b, napi_value object, Tox_Friend_Number number)
{
    uint8_t key[TOX_PUBLIC_KEY_SIZE];
    return tox_friend_get_public_key(b->instance->tox, number, key, NULL)
        && set_u32(b->env, object, "friend_number", number)
        && set_bytes(b->env, object, "friend_public_key", key, sizeof(key));
}

/* Set the number and id of a file. An ended transfer gets the id we kept.
 *
 * TODO(iphydf): Use the file serial from the event once toxcore has one. */
static bool set_file(
    Batch *b, napi_value object, Tox_Friend_Number friend_number, Tox_File_Number number)
{
    uint8_t id[TOX_FILE_ID_LENGTH];

    if (tox_file_get_file_id(b->instance->tox, friend_number, number, id, NULL)) {
        if (!keep_file_id(b->instance, friend_number, number, id)) {
            napi_throw_error(b->env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
            return false;
        }
    } else {
        const File_Id *kept = find_file(b->keys, friend_number, number);

        if (kept == NULL) {
            return false;
        }

        memcpy(id, kept->id, sizeof(id));
    }

    return set_u32(b->env, object, "file_number", number)
        && set_bytes(b->env, object, "file_id", id, sizeof(id));
}

static bool set_conference(Batch *b, napi_value object, Tox_Conference_Number number)
{
    uint8_t id[TOX_CONFERENCE_ID_SIZE];
    return tox_conference_get_id(b->instance->tox, number, id)
        && set_u32(b->env, object, "conference_number", number)
        && set_bytes(b->env, object, "conference_id", id, sizeof(id));
}

/* Set a conference peer's number and key. Before a change of the peer list in
 * this iteration, the number is one from before the iteration.
 *
 * TODO(iphydf): Take the key from the event once toxcore has it. */
static bool set_conference_peer(Batch *b, napi_value object, Tox_Conference_Number conference,
    Tox_Conference_Peer_Number number)
{
    uint8_t key[TOX_PUBLIC_KEY_SIZE];

    if (peers_change_later(b, conference)) {
        const Conference_Peers *kept = find_conference(b->keys, conference);

        if (kept == NULL || number >= kept->count) {
            return false;
        }

        memcpy(key, kept->keys[number], sizeof(key));
    } else if (!tox_conference_peer_get_public_key(
                   b->instance->tox, conference, number, key, NULL)) {
        return false;
    }

    return set_u32(b->env, object, "peer_number", number)
        && set_bytes(b->env, object, "peer_public_key", key, sizeof(key));
}

static bool set_group(Batch *b, napi_value object, Tox_Group_Number number)
{
    uint8_t chat_id[TOX_GROUP_CHAT_ID_SIZE];
    return tox_group_get_chat_id(b->instance->tox, number, chat_id, NULL)
        && set_u32(b->env, object, "group_number", number)
        && set_bytes(b->env, object, "group_chat_id", chat_id, sizeof(chat_id));
}

/* Set a group peer's id and key as `<name>_id` and `<name>_public_key`. A peer
 * that toxcore has removed gets the key we kept.
 *
 * TODO(iphydf): Take the key from the event once toxcore has it. */
static bool set_group_peer(
    Batch *b, napi_value object, const char *name, Tox_Group_Number group, Tox_Group_Peer_Number id)
{
    uint8_t key[TOX_GROUP_PEER_PUBLIC_KEY_SIZE];

    if (tox_group_peer_get_public_key(b->instance->tox, group, id, key, NULL)) {
        if (!keep_peer(b->keys, group, id, key)) {
            napi_throw_error(b->env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
            return false;
        }
    } else {
        const Peer_Key *kept = find_peer(b->keys, group, id);

        if (kept == NULL) {
            return false;
        }

        memcpy(key, kept->key, sizeof(key));
    }

    char id_name[32];
    char key_name[32];
    snprintf(id_name, sizeof(id_name), "%s_id", name);
    snprintf(key_name, sizeof(key_name), "%s_public_key", name);
    return set_u32(b->env, object, id_name, id)
        && set_bytes(b->env, object, key_name, key, sizeof(key));
}

static bool set_message_type(
    napi_env env, napi_value object, const char *name, Tox_Message_Type type)
{
    return set_enum(env, object, name, tox_message_type_to_string(type), "TOX_MESSAGE_TYPE_");
}

/* TODO(iphydf): Toxcore renames the event types to `TOX_EVENT_TYPE_*`. */
static bool set_friend_event(Batch *b, napi_value object, const Tox_Event *event)
{
    napi_env env = b->env;
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_SELF_CONNECTION_STATUS: {
        const Tox_Event_Self_Connection_Status *e = tox_event_get_self_connection_status(event);
        return set_enum(env, object, "connection_status",
            tox_connection_to_string(tox_event_self_connection_status_get_connection_status(e)),
            "TOX_CONNECTION_");
    }

    case TOX_EVENT_FRIEND_REQUEST: {
        const Tox_Event_Friend_Request *e = tox_event_get_friend_request(event);
        return set_bytes(env, object, "public_key", tox_event_friend_request_get_public_key(e),
                   TOX_PUBLIC_KEY_SIZE)
            && set_bytes(env, object, "message", tox_event_friend_request_get_message(e),
                tox_event_friend_request_get_message_length(e));
    }

    case TOX_EVENT_FRIEND_CONNECTION_STATUS: {
        const Tox_Event_Friend_Connection_Status *e = tox_event_get_friend_connection_status(event);
        return set_friend(b, object, tox_event_friend_connection_status_get_friend_number(e))
            && set_enum(env, object, "connection_status",
                tox_connection_to_string(
                    tox_event_friend_connection_status_get_connection_status(e)),
                "TOX_CONNECTION_");
    }

    case TOX_EVENT_FRIEND_LOSSY_PACKET: {
        const Tox_Event_Friend_Lossy_Packet *e = tox_event_get_friend_lossy_packet(event);
        return set_friend(b, object, tox_event_friend_lossy_packet_get_friend_number(e))
            && set_bytes(env, object, "data", tox_event_friend_lossy_packet_get_data(e),
                tox_event_friend_lossy_packet_get_data_length(e));
    }

    case TOX_EVENT_FRIEND_LOSSLESS_PACKET: {
        const Tox_Event_Friend_Lossless_Packet *e = tox_event_get_friend_lossless_packet(event);
        return set_friend(b, object, tox_event_friend_lossless_packet_get_friend_number(e))
            && set_bytes(env, object, "data", tox_event_friend_lossless_packet_get_data(e),
                tox_event_friend_lossless_packet_get_data_length(e));
    }

    case TOX_EVENT_FRIEND_NAME: {
        const Tox_Event_Friend_Name *e = tox_event_get_friend_name(event);
        return set_friend(b, object, tox_event_friend_name_get_friend_number(e))
            && set_bytes(env, object, "name", tox_event_friend_name_get_name(e),
                tox_event_friend_name_get_name_length(e));
    }

    case TOX_EVENT_FRIEND_STATUS: {
        const Tox_Event_Friend_Status *e = tox_event_get_friend_status(event);
        return set_friend(b, object, tox_event_friend_status_get_friend_number(e))
            && set_enum(env, object, "status",
                tox_user_status_to_string(tox_event_friend_status_get_status(e)),
                "TOX_USER_STATUS_");
    }

    case TOX_EVENT_FRIEND_STATUS_MESSAGE: {
        const Tox_Event_Friend_Status_Message *e = tox_event_get_friend_status_message(event);
        return set_friend(b, object, tox_event_friend_status_message_get_friend_number(e))
            && set_bytes(env, object, "message", tox_event_friend_status_message_get_message(e),
                tox_event_friend_status_message_get_message_length(e));
    }

    case TOX_EVENT_FRIEND_MESSAGE: {
        const Tox_Event_Friend_Message *e = tox_event_get_friend_message(event);
        return set_friend(b, object, tox_event_friend_message_get_friend_number(e))
            && set_message_type(env, object, "type", tox_event_friend_message_get_type(e))
            && set_bytes(env, object, "message", tox_event_friend_message_get_message(e),
                tox_event_friend_message_get_message_length(e));
    }

    case TOX_EVENT_FRIEND_READ_RECEIPT: {
        const Tox_Event_Friend_Read_Receipt *e = tox_event_get_friend_read_receipt(event);
        return set_friend(b, object, tox_event_friend_read_receipt_get_friend_number(e))
            && set_u32(env, object, "message_id", tox_event_friend_read_receipt_get_message_id(e));
    }

    case TOX_EVENT_FRIEND_TYPING: {
        const Tox_Event_Friend_Typing *e = tox_event_get_friend_typing(event);
        return set_friend(b, object, tox_event_friend_typing_get_friend_number(e))
            && set_property(
                env, object, "typing", make_bool(env, tox_event_friend_typing_get_typing(e)));
    }

    case TOX_EVENT_FILE_RECV: {
        const Tox_Event_File_Recv *e = tox_event_get_file_recv(event);
        return set_friend(b, object, tox_event_file_recv_get_friend_number(e))
            && set_file(b, object, tox_event_file_recv_get_friend_number(e),
                tox_event_file_recv_get_file_number(e))
            && set_u32(env, object, "kind", tox_event_file_recv_get_kind(e))
            && set_property(
                env, object, "file_size", make_u64(env, tox_event_file_recv_get_file_size(e)))
            && set_bytes(env, object, "filename", tox_event_file_recv_get_filename(e),
                tox_event_file_recv_get_filename_length(e));
    }

    case TOX_EVENT_FILE_RECV_CONTROL: {
        const Tox_Event_File_Recv_Control *e = tox_event_get_file_recv_control(event);
        return set_friend(b, object, tox_event_file_recv_control_get_friend_number(e))
            && set_file(b, object, tox_event_file_recv_control_get_friend_number(e),
                tox_event_file_recv_control_get_file_number(e))
            && set_enum(env, object, "control",
                tox_file_control_to_string(tox_event_file_recv_control_get_control(e)),
                "TOX_FILE_CONTROL_");
    }

    case TOX_EVENT_FILE_RECV_CHUNK: {
        const Tox_Event_File_Recv_Chunk *e = tox_event_get_file_recv_chunk(event);
        return set_friend(b, object, tox_event_file_recv_chunk_get_friend_number(e))
            && set_file(b, object, tox_event_file_recv_chunk_get_friend_number(e),
                tox_event_file_recv_chunk_get_file_number(e))
            && set_property(
                env, object, "position", make_u64(env, tox_event_file_recv_chunk_get_position(e)))
            && set_bytes(env, object, "data", tox_event_file_recv_chunk_get_data(e),
                tox_event_file_recv_chunk_get_data_length(e));
    }

    case TOX_EVENT_FILE_CHUNK_REQUEST: {
        const Tox_Event_File_Chunk_Request *e = tox_event_get_file_chunk_request(event);
        return set_friend(b, object, tox_event_file_chunk_request_get_friend_number(e))
            && set_file(b, object, tox_event_file_chunk_request_get_friend_number(e),
                tox_event_file_chunk_request_get_file_number(e))
            && set_property(env, object, "position",
                make_u64(env, tox_event_file_chunk_request_get_position(e)))
            && set_u32(env, object, "length", tox_event_file_chunk_request_get_length(e));
    }

    default:
        return true;
    }
}

static bool set_conference_event(Batch *b, napi_value object, const Tox_Event *event)
{
    napi_env env = b->env;
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_CONFERENCE_INVITE: {
        const Tox_Event_Conference_Invite *e = tox_event_get_conference_invite(event);
        return set_friend(b, object, tox_event_conference_invite_get_friend_number(e))
            && set_enum(env, object, "type",
                tox_conference_type_to_string(tox_event_conference_invite_get_type(e)),
                "TOX_CONFERENCE_TYPE_")
            && set_bytes(env, object, "cookie", tox_event_conference_invite_get_cookie(e),
                tox_event_conference_invite_get_cookie_length(e));
    }

    case TOX_EVENT_CONFERENCE_CONNECTED: {
        const Tox_Event_Conference_Connected *e = tox_event_get_conference_connected(event);
        return set_conference(b, object, tox_event_conference_connected_get_conference_number(e));
    }

    case TOX_EVENT_CONFERENCE_PEER_LIST_CHANGED: {
        const Tox_Event_Conference_Peer_List_Changed *e
            = tox_event_get_conference_peer_list_changed(event);
        return set_conference(
            b, object, tox_event_conference_peer_list_changed_get_conference_number(e));
    }

    case TOX_EVENT_CONFERENCE_PEER_NAME: {
        const Tox_Event_Conference_Peer_Name *e = tox_event_get_conference_peer_name(event);
        return set_conference(b, object, tox_event_conference_peer_name_get_conference_number(e))
            && set_conference_peer(b, object,
                tox_event_conference_peer_name_get_conference_number(e),
                tox_event_conference_peer_name_get_peer_number(e))
            && set_bytes(env, object, "name", tox_event_conference_peer_name_get_name(e),
                tox_event_conference_peer_name_get_name_length(e));
    }

    case TOX_EVENT_CONFERENCE_TITLE: {
        const Tox_Event_Conference_Title *e = tox_event_get_conference_title(event);
        return set_conference(b, object, tox_event_conference_title_get_conference_number(e))
            && set_conference_peer(b, object, tox_event_conference_title_get_conference_number(e),
                tox_event_conference_title_get_peer_number(e))
            && set_bytes(env, object, "title", tox_event_conference_title_get_title(e),
                tox_event_conference_title_get_title_length(e));
    }

    case TOX_EVENT_CONFERENCE_MESSAGE: {
        const Tox_Event_Conference_Message *e = tox_event_get_conference_message(event);
        return set_conference(b, object, tox_event_conference_message_get_conference_number(e))
            && set_conference_peer(b, object, tox_event_conference_message_get_conference_number(e),
                tox_event_conference_message_get_peer_number(e))
            && set_message_type(env, object, "type", tox_event_conference_message_get_type(e))
            && set_bytes(env, object, "message", tox_event_conference_message_get_message(e),
                tox_event_conference_message_get_message_length(e));
    }

    default:
        return true;
    }
}

static bool set_group_event(Batch *b, napi_value object, const Tox_Event *event)
{
    napi_env env = b->env;
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_GROUP_PEER_NAME: {
        const Tox_Event_Group_Peer_Name *e = tox_event_get_group_peer_name(event);
        return set_group(b, object, tox_event_group_peer_name_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_peer_name_get_group_number(e),
                tox_event_group_peer_name_get_peer_id(e))
            && set_bytes(env, object, "name", tox_event_group_peer_name_get_name(e),
                tox_event_group_peer_name_get_name_length(e));
    }

    case TOX_EVENT_GROUP_PEER_STATUS: {
        const Tox_Event_Group_Peer_Status *e = tox_event_get_group_peer_status(event);
        return set_group(b, object, tox_event_group_peer_status_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_peer_status_get_group_number(e),
                tox_event_group_peer_status_get_peer_id(e))
            && set_enum(env, object, "status",
                tox_user_status_to_string(tox_event_group_peer_status_get_status(e)),
                "TOX_USER_STATUS_");
    }

    case TOX_EVENT_GROUP_TOPIC: {
        const Tox_Event_Group_Topic *e = tox_event_get_group_topic(event);
        return set_group(b, object, tox_event_group_topic_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_topic_get_group_number(e),
                tox_event_group_topic_get_peer_id(e))
            && set_bytes(env, object, "topic", tox_event_group_topic_get_topic(e),
                tox_event_group_topic_get_topic_length(e));
    }

    case TOX_EVENT_GROUP_PRIVACY_STATE: {
        const Tox_Event_Group_Privacy_State *e = tox_event_get_group_privacy_state(event);
        return set_group(b, object, tox_event_group_privacy_state_get_group_number(e))
            && set_enum(env, object, "privacy_state",
                tox_group_privacy_state_to_string(
                    tox_event_group_privacy_state_get_privacy_state(e)),
                "TOX_GROUP_PRIVACY_STATE_");
    }

    case TOX_EVENT_GROUP_VOICE_STATE: {
        const Tox_Event_Group_Voice_State *e = tox_event_get_group_voice_state(event);
        return set_group(b, object, tox_event_group_voice_state_get_group_number(e))
            && set_enum(env, object, "voice_state",
                tox_group_voice_state_to_string(tox_event_group_voice_state_get_voice_state(e)),
                "TOX_GROUP_VOICE_STATE_");
    }

    case TOX_EVENT_GROUP_TOPIC_LOCK: {
        const Tox_Event_Group_Topic_Lock *e = tox_event_get_group_topic_lock(event);
        return set_group(b, object, tox_event_group_topic_lock_get_group_number(e))
            && set_enum(env, object, "topic_lock",
                tox_group_topic_lock_to_string(tox_event_group_topic_lock_get_topic_lock(e)),
                "TOX_GROUP_TOPIC_LOCK_");
    }

    case TOX_EVENT_GROUP_PEER_LIMIT: {
        const Tox_Event_Group_Peer_Limit *e = tox_event_get_group_peer_limit(event);
        return set_group(b, object, tox_event_group_peer_limit_get_group_number(e))
            && set_u32(env, object, "peer_limit", tox_event_group_peer_limit_get_peer_limit(e));
    }

    case TOX_EVENT_GROUP_PASSWORD: {
        const Tox_Event_Group_Password *e = tox_event_get_group_password(event);
        return set_group(b, object, tox_event_group_password_get_group_number(e))
            && set_bytes(env, object, "password", tox_event_group_password_get_password(e),
                tox_event_group_password_get_password_length(e));
    }

    case TOX_EVENT_GROUP_MESSAGE: {
        const Tox_Event_Group_Message *e = tox_event_get_group_message(event);
        return set_group(b, object, tox_event_group_message_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_message_get_group_number(e),
                tox_event_group_message_get_peer_id(e))
            && set_message_type(
                env, object, "message_type", tox_event_group_message_get_message_type(e))
            && set_bytes(env, object, "message", tox_event_group_message_get_message(e),
                tox_event_group_message_get_message_length(e))
            && set_u32(env, object, "message_id", tox_event_group_message_get_message_id(e));
    }

    case TOX_EVENT_GROUP_PRIVATE_MESSAGE: {
        const Tox_Event_Group_Private_Message *e = tox_event_get_group_private_message(event);
        return set_group(b, object, tox_event_group_private_message_get_group_number(e))
            && set_group_peer(b, object, "peer",
                tox_event_group_private_message_get_group_number(e),
                tox_event_group_private_message_get_peer_id(e))
            && set_message_type(
                env, object, "message_type", tox_event_group_private_message_get_message_type(e))
            && set_bytes(env, object, "message", tox_event_group_private_message_get_message(e),
                tox_event_group_private_message_get_message_length(e))
            && set_u32(
                env, object, "message_id", tox_event_group_private_message_get_message_id(e));
    }

    case TOX_EVENT_GROUP_CUSTOM_PACKET: {
        const Tox_Event_Group_Custom_Packet *e = tox_event_get_group_custom_packet(event);
        return set_group(b, object, tox_event_group_custom_packet_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_custom_packet_get_group_number(e),
                tox_event_group_custom_packet_get_peer_id(e))
            && set_bytes(env, object, "data", tox_event_group_custom_packet_get_data(e),
                tox_event_group_custom_packet_get_data_length(e));
    }

    case TOX_EVENT_GROUP_CUSTOM_PRIVATE_PACKET: {
        const Tox_Event_Group_Custom_Private_Packet *e
            = tox_event_get_group_custom_private_packet(event);
        return set_group(b, object, tox_event_group_custom_private_packet_get_group_number(e))
            && set_group_peer(b, object, "peer",
                tox_event_group_custom_private_packet_get_group_number(e),
                tox_event_group_custom_private_packet_get_peer_id(e))
            && set_bytes(env, object, "data", tox_event_group_custom_private_packet_get_data(e),
                tox_event_group_custom_private_packet_get_data_length(e));
    }

    case TOX_EVENT_GROUP_INVITE: {
        const Tox_Event_Group_Invite *e = tox_event_get_group_invite(event);
        return set_friend(b, object, tox_event_group_invite_get_friend_number(e))
            && set_bytes(env, object, "invite_data", tox_event_group_invite_get_invite_data(e),
                tox_event_group_invite_get_invite_data_length(e))
            && set_bytes(env, object, "group_name", tox_event_group_invite_get_group_name(e),
                tox_event_group_invite_get_group_name_length(e));
    }

    case TOX_EVENT_GROUP_PEER_JOIN: {
        const Tox_Event_Group_Peer_Join *e = tox_event_get_group_peer_join(event);
        return set_group(b, object, tox_event_group_peer_join_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_peer_join_get_group_number(e),
                tox_event_group_peer_join_get_peer_id(e));
    }

    case TOX_EVENT_GROUP_PEER_EXIT: {
        const Tox_Event_Group_Peer_Exit *e = tox_event_get_group_peer_exit(event);
        return set_group(b, object, tox_event_group_peer_exit_get_group_number(e))
            && set_group_peer(b, object, "peer", tox_event_group_peer_exit_get_group_number(e),
                tox_event_group_peer_exit_get_peer_id(e))
            && set_enum(env, object, "exit_type",
                tox_group_exit_type_to_string(tox_event_group_peer_exit_get_exit_type(e)),
                "TOX_GROUP_EXIT_TYPE_")
            && set_bytes(env, object, "name", tox_event_group_peer_exit_get_name(e),
                tox_event_group_peer_exit_get_name_length(e))
            && set_bytes(env, object, "part_message", tox_event_group_peer_exit_get_part_message(e),
                tox_event_group_peer_exit_get_part_message_length(e));
    }

    case TOX_EVENT_GROUP_SELF_JOIN: {
        const Tox_Event_Group_Self_Join *e = tox_event_get_group_self_join(event);
        return set_group(b, object, tox_event_group_self_join_get_group_number(e));
    }

    case TOX_EVENT_GROUP_JOIN_FAIL: {
        const Tox_Event_Group_Join_Fail *e = tox_event_get_group_join_fail(event);
        return set_group(b, object, tox_event_group_join_fail_get_group_number(e))
            && set_enum(env, object, "fail_type",
                tox_group_join_fail_to_string(tox_event_group_join_fail_get_fail_type(e)),
                "TOX_GROUP_JOIN_FAIL_");
    }

    case TOX_EVENT_GROUP_MODERATION: {
        const Tox_Event_Group_Moderation *e = tox_event_get_group_moderation(event);
        return set_group(b, object, tox_event_group_moderation_get_group_number(e))
            && set_group_peer(b, object, "source_peer",
                tox_event_group_moderation_get_group_number(e),
                tox_event_group_moderation_get_source_peer_id(e))
            && set_group_peer(b, object, "target_peer",
                tox_event_group_moderation_get_group_number(e),
                tox_event_group_moderation_get_target_peer_id(e))
            && set_enum(env, object, "mod_type",
                tox_group_mod_event_to_string(tox_event_group_moderation_get_mod_type(e)),
                "TOX_GROUP_MOD_EVENT_");
    }

    default:
        return true;
    }
}

/* Copy an event into an object with the names of the C getters. Events this
 * addon doesn't know yet get only the `event` field. Returns NULL if it threw,
 * or if we don't know a key of the event any more. */
static napi_value make_event(Batch *b, const Tox_Event *event)
{
    napi_value object;

    if (napi_create_object(b->env, &object) != napi_ok) {
        throw_last_error(b->env);
        return NULL;
    }

    const bool ok = set_enum(b->env, object, "event",
                        tox_event_type_to_string(tox_event_get_type(event)), "TOX_EVENT_")
        && set_friend_event(b, object, event) && set_conference_event(b, object, event)
        && set_group_event(b, object, event);
    return ok ? object : NULL;
}

/* Forget the keys of what ends with `event`.
 *
 * TODO(iphydf): Remove with `Keys`. */
static void forget_ended(Keys *keys, const Tox_Event *event)
{
    switch (tox_event_get_type(event)) {
    case TOX_EVENT_FILE_RECV_CHUNK: {
        const Tox_Event_File_Recv_Chunk *e = tox_event_get_file_recv_chunk(event);

        if (tox_event_file_recv_chunk_get_data_length(e) == 0) {
            forget_file(keys, tox_event_file_recv_chunk_get_friend_number(e),
                tox_event_file_recv_chunk_get_file_number(e));
        }

        break;
    }

    case TOX_EVENT_FILE_CHUNK_REQUEST: {
        const Tox_Event_File_Chunk_Request *e = tox_event_get_file_chunk_request(event);

        if (tox_event_file_chunk_request_get_length(e) == 0) {
            forget_file(keys, tox_event_file_chunk_request_get_friend_number(e),
                tox_event_file_chunk_request_get_file_number(e));
        }

        break;
    }

    case TOX_EVENT_FILE_RECV_CONTROL: {
        const Tox_Event_File_Recv_Control *e = tox_event_get_file_recv_control(event);

        if (tox_event_file_recv_control_get_control(e) == TOX_FILE_CONTROL_CANCEL) {
            forget_file(keys, tox_event_file_recv_control_get_friend_number(e),
                tox_event_file_recv_control_get_file_number(e));
        }

        break;
    }

    case TOX_EVENT_GROUP_PEER_EXIT: {
        const Tox_Event_Group_Peer_Exit *e = tox_event_get_group_peer_exit(event);
        forget_peer(keys, tox_event_group_peer_exit_get_group_number(e),
            tox_event_group_peer_exit_get_peer_id(e));
        break;
    }

    default:
        break;
    }
}

/* Toxcore has no names for this enum yet.
 *
 * TODO(iphydf): Use toxcore's once it has them. */
static const char *tox_err_events_iterate_to_string(Tox_Err_Events_Iterate value)
{
    switch (value) {
    case TOX_ERR_EVENTS_ITERATE_OK:
        return "TOX_ERR_EVENTS_ITERATE_OK";

    case TOX_ERR_EVENTS_ITERATE_MALLOC:
        return "TOX_ERR_EVENTS_ITERATE_MALLOC";
    }

    return "<invalid>";
}

static napi_value js_tox_events_iterate(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Instance *instance = arg_live_instance(&c);

    if (!c.ok) {
        return NULL;
    }

    Keys *keys = keys_of(instance);

    if (keys == NULL) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    Tox_Err_Events_Iterate err;
    Tox_Events *events = tox_events_iterate(instance->tox, NULL, &err);

    if (err != TOX_ERR_EVENTS_ITERATE_OK) {
        tox_events_free(events);
        return throw_tox_error(env, "Tox_Err_Events_Iterate", "tox_events_iterate",
            tox_err_events_iterate_to_string(err) + strlen("TOX_ERR_EVENTS_ITERATE_"));
    }

    const uint32_t size = tox_events_get_size(events);
    napi_value list;
    uint32_t count = 0;

    if (napi_create_array(env, &list) != napi_ok) {
        tox_events_free(events);
        throw_last_error(env);
        return NULL;
    }

    Batch b = {env, instance, keys, events, 0};
    bool ok = true;

    for (b.index = 0; ok && b.index < size; ++b.index) {
        const Tox_Event *event = tox_events_get(events, b.index);
        napi_value object = make_event(&b, event);
        bool pending = false;
        napi_is_exception_pending(env, &pending);

        if (pending) {
            ok = false;
        } else if (object != NULL && napi_set_element(env, list, count++, object) != napi_ok) {
            throw_last_error(env);
            ok = false;
        }

        forget_ended(keys, event);
    }

    /* The first events of the next iteration use the peer numbers of now.
     *
     * TODO(iphydf): Remove once toxcore's conference events have the keys. */
    for (uint32_t i = 0; ok && i < size; ++i) {
        const Tox_Event *event = tox_events_get(events, i);

        if (tox_event_get_type(event) == TOX_EVENT_CONFERENCE_PEER_LIST_CHANGED
            && !keep_conference_peers(instance->tox, keys,
                tox_event_conference_peer_list_changed_get_conference_number(
                    tox_event_get_conference_peer_list_changed(event)))) {
            napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
            ok = false;
        }
    }

    tox_events_free(events);
    return ok ? list : NULL;
}

bool define_events(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {FUNCTION(tox_events_iterate)};
    return define_functions(env, exports, functions, 1);
}
