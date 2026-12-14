/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "addon.h"

static Tox_File_Control arg_file_control(Call *c)
{
    static const Tox_File_Control controls[]
        = {TOX_FILE_CONTROL_RESUME, TOX_FILE_CONTROL_PAUSE, TOX_FILE_CONTROL_CANCEL};
    const char *names[] = {tox_file_control_to_string(controls[0]),
        tox_file_control_to_string(controls[1]), tox_file_control_to_string(controls[2])};
    return controls[arg_enum(c, "control", "TOX_FILE_CONTROL_", names, 3)];
}

static napi_value js_tox_file_send(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 6);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const uint32_t kind = arg_u32(&c, "kind");
    const uint64_t file_size = arg_u64(&c, "file_size");
    const uint8_t *file_id = arg_optional_fixed(&c, "file_id", TOX_FILE_ID_SIZE);
    size_t filename_length;
    const uint8_t *filename = arg_bytes(&c, "filename", &filename_length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_Send err;
    const Tox_File_Number file_number = tox_file_send(
        tox, friend_number, kind, file_size, file_id, filename, filename_length, &err);
    CHECK_ERROR(env, err, Tox_Err_File_Send, TOX_ERR_FILE_SEND_, tox_err_file_send_to_string,
        "tox_file_send");
    return make_u32(env, file_number);
}

static napi_value js_tox_file_control(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_File_Number file_number = arg_u32(&c, "file_number");
    const Tox_File_Control control = arg_file_control(&c);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_Control err;
    tox_file_control(tox, friend_number, file_number, control, &err);
    CHECK_ERROR(env, err, Tox_Err_File_Control, TOX_ERR_FILE_CONTROL_,
        tox_err_file_control_to_string, "tox_file_control");
    return NULL;
}

static napi_value js_tox_file_seek(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_File_Number file_number = arg_u32(&c, "file_number");
    const uint64_t position = arg_u64(&c, "position");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_Seek err;
    tox_file_seek(tox, friend_number, file_number, position, &err);
    CHECK_ERROR(env, err, Tox_Err_File_Seek, TOX_ERR_FILE_SEEK_, tox_err_file_seek_to_string,
        "tox_file_seek");
    return NULL;
}

static napi_value js_tox_file_get_file_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_File_Number file_number = arg_u32(&c, "file_number");
    Tox_File_Id file_id;

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_Get err;
    tox_file_get_file_id(tox, friend_number, file_number, file_id, &err);
    CHECK_ERROR(env, err, Tox_Err_File_Get, TOX_ERR_FILE_GET_, tox_err_file_get_to_string,
        "tox_file_get_file_id");
    return make_bytes(env, file_id, sizeof(file_id));
}

static napi_value js_tox_file_get_serial(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_File_Number file_number = arg_u32(&c, "file_number");

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_Get err;
    const Tox_File_Serial serial = tox_file_get_serial(tox, friend_number, file_number, &err);
    CHECK_ERROR(env, err, Tox_Err_File_Get, TOX_ERR_FILE_GET_, tox_err_file_get_to_string,
        "tox_file_get_serial");
    return make_u64(env, serial);
}

static napi_value js_tox_file_by_id(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const uint8_t *file_id = arg_fixed(&c, "file_id", TOX_FILE_ID_SIZE);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_By_Id err;
    const Tox_File_Number file_number = tox_file_by_id(tox, friend_number, file_id, &err);
    CHECK_ERROR(env, err, Tox_Err_File_By_Id, TOX_ERR_FILE_BY_ID_, tox_err_file_by_id_to_string,
        "tox_file_by_id");
    return make_u32(env, file_number);
}

static napi_value js_tox_file_send_chunk(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 5);
    Tox *tox = arg_tox(&c);
    const Tox_Friend_Number friend_number = arg_u32(&c, "friend_number");
    const Tox_File_Number file_number = arg_u32(&c, "file_number");
    const uint64_t position = arg_u64(&c, "position");
    size_t length;
    const uint8_t *data = arg_bytes(&c, "data", &length);

    if (!c.ok) {
        return NULL;
    }

    Tox_Err_File_Send_Chunk err;
    tox_file_send_chunk(tox, friend_number, file_number, position, data, length, &err);
    CHECK_ERROR(env, err, Tox_Err_File_Send_Chunk, TOX_ERR_FILE_SEND_CHUNK_,
        tox_err_file_send_chunk_to_string, "tox_file_send_chunk");
    return NULL;
}

bool define_file(napi_env env, napi_value exports)
{
    static const Constant kinds[] = {
        {"DATA", TOX_FILE_KIND_DATA},
        {"AVATAR", TOX_FILE_KIND_AVATAR},
        {"STICKER", TOX_FILE_KIND_STICKER},
        {"SHA1", TOX_FILE_KIND_SHA1},
    };
    const napi_property_descriptor functions[] = {
        FUNCTION(tox_file_send),
        FUNCTION(tox_file_control),
        FUNCTION(tox_file_seek),
        FUNCTION(tox_file_get_file_id),
        FUNCTION(tox_file_get_serial),
        FUNCTION(tox_file_by_id),
        FUNCTION(tox_file_send_chunk),
    };
    return set_property(
               env, exports, "file_kinds", make_constants(env, kinds, sizeof(kinds) / sizeof(kinds[0])))
        && define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
