/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <stdlib.h>
#include <tox/toxav.h>

#include "addon.h"

/* The names of the ToxAV enums. Toxcore has none yet.
 *
 * TODO(iphydf): Use toxcore's once it has them. */
static const char *toxav_err_new_to_string(Toxav_Err_New value)
{
    switch (value) {
    case TOXAV_ERR_NEW_OK:
        return "TOXAV_ERR_NEW_OK";

    case TOXAV_ERR_NEW_NULL:
        return "TOXAV_ERR_NEW_NULL";

    case TOXAV_ERR_NEW_MALLOC:
        return "TOXAV_ERR_NEW_MALLOC";

    case TOXAV_ERR_NEW_MULTIPLE:
        return "TOXAV_ERR_NEW_MULTIPLE";
    }

    return "<invalid>";
}

static const char *toxav_err_call_to_string(Toxav_Err_Call value)
{
    switch (value) {
    case TOXAV_ERR_CALL_OK:
        return "TOXAV_ERR_CALL_OK";

    case TOXAV_ERR_CALL_MALLOC:
        return "TOXAV_ERR_CALL_MALLOC";

    case TOXAV_ERR_CALL_SYNC:
        return "TOXAV_ERR_CALL_SYNC";

    case TOXAV_ERR_CALL_FRIEND_NOT_FOUND:
        return "TOXAV_ERR_CALL_FRIEND_NOT_FOUND";

    case TOXAV_ERR_CALL_FRIEND_NOT_CONNECTED:
        return "TOXAV_ERR_CALL_FRIEND_NOT_CONNECTED";

    case TOXAV_ERR_CALL_FRIEND_ALREADY_IN_CALL:
        return "TOXAV_ERR_CALL_FRIEND_ALREADY_IN_CALL";

    case TOXAV_ERR_CALL_INVALID_BIT_RATE:
        return "TOXAV_ERR_CALL_INVALID_BIT_RATE";
    }

    return "<invalid>";
}

static const char *toxav_err_answer_to_string(Toxav_Err_Answer value)
{
    switch (value) {
    case TOXAV_ERR_ANSWER_OK:
        return "TOXAV_ERR_ANSWER_OK";

    case TOXAV_ERR_ANSWER_SYNC:
        return "TOXAV_ERR_ANSWER_SYNC";

    case TOXAV_ERR_ANSWER_CODEC_INITIALIZATION:
        return "TOXAV_ERR_ANSWER_CODEC_INITIALIZATION";

    case TOXAV_ERR_ANSWER_FRIEND_NOT_FOUND:
        return "TOXAV_ERR_ANSWER_FRIEND_NOT_FOUND";

    case TOXAV_ERR_ANSWER_FRIEND_NOT_CALLING:
        return "TOXAV_ERR_ANSWER_FRIEND_NOT_CALLING";

    case TOXAV_ERR_ANSWER_INVALID_BIT_RATE:
        return "TOXAV_ERR_ANSWER_INVALID_BIT_RATE";
    }

    return "<invalid>";
}

static const char *toxav_call_control_to_string(Toxav_Call_Control value)
{
    switch (value) {
    case TOXAV_CALL_CONTROL_RESUME:
        return "TOXAV_CALL_CONTROL_RESUME";

    case TOXAV_CALL_CONTROL_PAUSE:
        return "TOXAV_CALL_CONTROL_PAUSE";

    case TOXAV_CALL_CONTROL_CANCEL:
        return "TOXAV_CALL_CONTROL_CANCEL";

    case TOXAV_CALL_CONTROL_MUTE_AUDIO:
        return "TOXAV_CALL_CONTROL_MUTE_AUDIO";

    case TOXAV_CALL_CONTROL_UNMUTE_AUDIO:
        return "TOXAV_CALL_CONTROL_UNMUTE_AUDIO";

    case TOXAV_CALL_CONTROL_HIDE_VIDEO:
        return "TOXAV_CALL_CONTROL_HIDE_VIDEO";

    case TOXAV_CALL_CONTROL_SHOW_VIDEO:
        return "TOXAV_CALL_CONTROL_SHOW_VIDEO";
    }

    return "<invalid>";
}

static const char *toxav_err_call_control_to_string(Toxav_Err_Call_Control value)
{
    switch (value) {
    case TOXAV_ERR_CALL_CONTROL_OK:
        return "TOXAV_ERR_CALL_CONTROL_OK";

    case TOXAV_ERR_CALL_CONTROL_SYNC:
        return "TOXAV_ERR_CALL_CONTROL_SYNC";

    case TOXAV_ERR_CALL_CONTROL_FRIEND_NOT_FOUND:
        return "TOXAV_ERR_CALL_CONTROL_FRIEND_NOT_FOUND";

    case TOXAV_ERR_CALL_CONTROL_FRIEND_NOT_IN_CALL:
        return "TOXAV_ERR_CALL_CONTROL_FRIEND_NOT_IN_CALL";

    case TOXAV_ERR_CALL_CONTROL_INVALID_TRANSITION:
        return "TOXAV_ERR_CALL_CONTROL_INVALID_TRANSITION";
    }

    return "<invalid>";
}

static const char *toxav_err_bit_rate_set_to_string(Toxav_Err_Bit_Rate_Set value)
{
    switch (value) {
    case TOXAV_ERR_BIT_RATE_SET_OK:
        return "TOXAV_ERR_BIT_RATE_SET_OK";

    case TOXAV_ERR_BIT_RATE_SET_SYNC:
        return "TOXAV_ERR_BIT_RATE_SET_SYNC";

    case TOXAV_ERR_BIT_RATE_SET_INVALID_BIT_RATE:
        return "TOXAV_ERR_BIT_RATE_SET_INVALID_BIT_RATE";

    case TOXAV_ERR_BIT_RATE_SET_FRIEND_NOT_FOUND:
        return "TOXAV_ERR_BIT_RATE_SET_FRIEND_NOT_FOUND";

    case TOXAV_ERR_BIT_RATE_SET_FRIEND_NOT_IN_CALL:
        return "TOXAV_ERR_BIT_RATE_SET_FRIEND_NOT_IN_CALL";
    }

    return "<invalid>";
}

static const char *toxav_err_send_frame_to_string(Toxav_Err_Send_Frame value)
{
    switch (value) {
    case TOXAV_ERR_SEND_FRAME_OK:
        return "TOXAV_ERR_SEND_FRAME_OK";

    case TOXAV_ERR_SEND_FRAME_NULL:
        return "TOXAV_ERR_SEND_FRAME_NULL";

    case TOXAV_ERR_SEND_FRAME_FRIEND_NOT_FOUND:
        return "TOXAV_ERR_SEND_FRAME_FRIEND_NOT_FOUND";

    case TOXAV_ERR_SEND_FRAME_FRIEND_NOT_IN_CALL:
        return "TOXAV_ERR_SEND_FRAME_FRIEND_NOT_IN_CALL";

    case TOXAV_ERR_SEND_FRAME_SYNC:
        return "TOXAV_ERR_SEND_FRAME_SYNC";

    case TOXAV_ERR_SEND_FRAME_INVALID:
        return "TOXAV_ERR_SEND_FRAME_INVALID";

    case TOXAV_ERR_SEND_FRAME_PAYLOAD_TYPE_DISABLED:
        return "TOXAV_ERR_SEND_FRAME_PAYLOAD_TYPE_DISABLED";

    case TOXAV_ERR_SEND_FRAME_RTP_FAILED:
        return "TOXAV_ERR_SEND_FRAME_RTP_FAILED";
    }

    return "<invalid>";
}

/* Callbacks can run in Tox iterations as well as ToxAV ones, so they queue
 * events in `events` for the next toxav_iterate. `av` is NULL after disposing
 * either the ToxAV or its Tox. */
struct Av {
    ToxAV *av;
    Tox *tox;
    Instance *instance;
    napi_env env;
    napi_ref events;
};

/* The type tag of Av externals. */
static const napi_type_tag av_tag = {0x5e6f708192a3b4c5ULL, 0xd6e7f8091a2b3c4dULL};

void kill_av(Av *av)
{
    if (av->av == NULL) {
        return;
    }

    /* Finalisers can't call into JavaScript. */
    toxav_callback_call(av->av, NULL, NULL);
    toxav_callback_call_state(av->av, NULL, NULL);
    toxav_callback_audio_bit_rate(av->av, NULL, NULL);
    toxav_callback_video_bit_rate(av->av, NULL, NULL);
    toxav_callback_audio_receive_frame(av->av, NULL, NULL);
    toxav_callback_video_receive_frame(av->av, NULL, NULL);
    toxav_kill(av->av);
    av->av = NULL;
    av->instance->av = NULL;
    av->instance = NULL;
}

static void finalize_av(napi_env env, void *data, void *hint)
{
    (void)hint;
    Av *av = (Av *)data;
    kill_av(av);

    if (av->events != NULL) {
        napi_delete_reference(env, av->events);
    }

    free(av);
}

/* Make an empty event queue for `av`. */
static bool new_queue(napi_env env, Av *av)
{
    napi_value events;

    if (napi_create_array(env, &events) != napi_ok
        || napi_create_reference(env, events, 1, &av->events) != napi_ok) {
        throw_last_error(env);
        return false;
    }

    return true;
}

/* Make an event object with the friend number and public key. */
static napi_value new_event(Av *av, const char *type, Tox_Friend_Number friend_number)
{
    uint8_t public_key[TOX_PUBLIC_KEY_SIZE] = {0};
    napi_value event;

    tox_friend_get_public_key(av->tox, friend_number, public_key, NULL);

    if (napi_create_object(av->env, &event) != napi_ok) {
        throw_last_error(av->env);
        return NULL;
    }

    if (!set_property(av->env, event, "event", make_string(av->env, type))
        || !set_property(av->env, event, "friend_number", make_u32(av->env, friend_number))
        || !set_property(av->env, event, "friend_public_key",
            make_bytes(av->env, public_key, sizeof(public_key)))) {
        return NULL;
    }

    return event;
}

/* Add an event to the queue. A NULL event threw, and stays out. */
static void queue_event(Av *av, napi_value event)
{
    napi_value events;
    uint32_t length;

    if (event == NULL) {
        return;
    }

    if (napi_get_reference_value(av->env, av->events, &events) != napi_ok
        || napi_get_array_length(av->env, events, &length) != napi_ok
        || napi_set_element(av->env, events, length, event) != napi_ok) {
        throw_last_error(av->env);
    }
}

/* Copy a plane into a Uint8Array, leaving out the padding after each row. A
 * negative stride means the rows go up in memory. */
static napi_value make_plane(
    napi_env env, const uint8_t *plane, int32_t stride, size_t width, size_t height)
{
    uint8_t *data;
    napi_value result = new_bytes(env, width * height, &data);

    if (result == NULL) {
        return NULL;
    }

    for (size_t row = 0; row < height; ++row) {
        memcpy(data + row * width, plane + (ptrdiff_t)row * stride, width);
    }

    return result;
}

static void handle_call(ToxAV *toxav, Tox_Friend_Number friend_number, bool audio_enabled,
    bool video_enabled, void *user_data)
{
    (void)toxav;
    Av *av = (Av *)user_data;
    napi_handle_scope scope;
    napi_open_handle_scope(av->env, &scope);
    napi_value event = new_event(av, "CALL", friend_number);

    if (event != NULL
        && (!set_property(av->env, event, "audio_enabled", make_bool(av->env, audio_enabled))
            || !set_property(av->env, event, "video_enabled", make_bool(av->env, video_enabled)))) {
        event = NULL;
    }

    queue_event(av, event);
    napi_close_handle_scope(av->env, scope);
}

/* The C names of the call state flags. Toxav_Friend_Call_State has no
 * to_string function. */
static const struct {
    uint32_t flag;
    const char *name;
} call_states[] = {
    {TOXAV_FRIEND_CALL_STATE_ERROR, "ERROR"},
    {TOXAV_FRIEND_CALL_STATE_FINISHED, "FINISHED"},
    {TOXAV_FRIEND_CALL_STATE_SENDING_A, "SENDING_A"},
    {TOXAV_FRIEND_CALL_STATE_SENDING_V, "SENDING_V"},
    {TOXAV_FRIEND_CALL_STATE_ACCEPTING_A, "ACCEPTING_A"},
    {TOXAV_FRIEND_CALL_STATE_ACCEPTING_V, "ACCEPTING_V"},
};

/* Make an array of the names of the flags set in `state`. */
static napi_value make_call_state(napi_env env, uint32_t state)
{
    napi_value names;
    uint32_t count = 0;

    if (napi_create_array(env, &names) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    for (size_t i = 0; i < sizeof(call_states) / sizeof(call_states[0]); ++i) {
        if ((state & call_states[i].flag) == 0) {
            continue;
        }

        napi_value name = make_string(env, call_states[i].name);

        if (name == NULL || napi_set_element(env, names, count++, name) != napi_ok) {
            throw_last_error(env);
            return NULL;
        }
    }

    return names;
}

static void handle_call_state(
    ToxAV *toxav, Tox_Friend_Number friend_number, uint32_t state, void *user_data)
{
    (void)toxav;
    Av *av = (Av *)user_data;
    napi_handle_scope scope;
    napi_open_handle_scope(av->env, &scope);
    napi_value event = new_event(av, "CALL_STATE", friend_number);

    if (event != NULL && !set_property(av->env, event, "state", make_call_state(av->env, state))) {
        event = NULL;
    }

    queue_event(av, event);
    napi_close_handle_scope(av->env, scope);
}

/* Queue a bit rate event: `type` is AUDIO_BIT_RATE or VIDEO_BIT_RATE. */
static void queue_bit_rate(
    Av *av, const char *type, Tox_Friend_Number friend_number, Toxav_Bit_Rate bit_rate)
{
    napi_handle_scope scope;
    napi_open_handle_scope(av->env, &scope);
    napi_value event = new_event(av, type, friend_number);

    if (event != NULL && !set_property(av->env, event, "bit_rate", make_u32(av->env, bit_rate))) {
        event = NULL;
    }

    queue_event(av, event);
    napi_close_handle_scope(av->env, scope);
}

static void handle_audio_bit_rate(
    ToxAV *toxav, Tox_Friend_Number friend_number, Toxav_Bit_Rate bit_rate, void *user_data)
{
    (void)toxav;
    queue_bit_rate((Av *)user_data, "AUDIO_BIT_RATE", friend_number, bit_rate);
}

static void handle_video_bit_rate(
    ToxAV *toxav, Tox_Friend_Number friend_number, Toxav_Bit_Rate bit_rate, void *user_data)
{
    (void)toxav;
    queue_bit_rate((Av *)user_data, "VIDEO_BIT_RATE", friend_number, bit_rate);
}

/* Make an Int16Array with a copy of the samples. */
static napi_value make_pcm(napi_env env, const int16_t *pcm, size_t count)
{
    napi_value buffer;
    napi_value result;
    void *data;

    if (napi_create_arraybuffer(env, count * sizeof(int16_t), &data, &buffer) != napi_ok
        || napi_create_typedarray(env, napi_int16_array, count, buffer, 0, &result) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    if (count != 0) {
        memcpy(data, pcm, count * sizeof(int16_t));
    }

    return result;
}

static void handle_audio_receive_frame(ToxAV *toxav, Tox_Friend_Number friend_number,
    const int16_t *pcm, size_t sample_count, Toxav_Channels channels,
    Toxav_Sampling_Rate sampling_rate, void *user_data)
{
    (void)toxav;
    Av *av = (Av *)user_data;
    napi_handle_scope scope;
    napi_open_handle_scope(av->env, &scope);
    napi_value event = new_event(av, "AUDIO_RECEIVE_FRAME", friend_number);

    if (event != NULL
        && (!set_property(av->env, event, "pcm", make_pcm(av->env, pcm, sample_count * channels))
            || !set_property(av->env, event, "channels", make_u32(av->env, channels))
            || !set_property(av->env, event, "sampling_rate", make_u32(av->env, sampling_rate)))) {
        event = NULL;
    }

    queue_event(av, event);
    napi_close_handle_scope(av->env, scope);
}

static void handle_video_receive_frame(ToxAV *toxav, Tox_Friend_Number friend_number,
    Toxav_Width width, Toxav_Height height, const uint8_t *y, const uint8_t *u, const uint8_t *v,
    int32_t ystride, int32_t ustride, int32_t vstride, void *user_data)
{
    (void)toxav;
    Av *av = (Av *)user_data;
    const size_t chroma_width = ((size_t)width + 1) / 2;
    const size_t chroma_height = ((size_t)height + 1) / 2;
    napi_handle_scope scope;
    napi_open_handle_scope(av->env, &scope);
    napi_value event = new_event(av, "VIDEO_RECEIVE_FRAME", friend_number);

    if (event != NULL
        && (!set_property(av->env, event, "width", make_u32(av->env, width))
            || !set_property(av->env, event, "height", make_u32(av->env, height))
            || !set_property(av->env, event, "y", make_plane(av->env, y, ystride, width, height))
            || !set_property(
                av->env, event, "u", make_plane(av->env, u, ustride, chroma_width, chroma_height))
            || !set_property(av->env, event, "v",
                make_plane(av->env, v, vstride, chroma_width, chroma_height)))) {
        event = NULL;
    }

    queue_event(av, event);
    napi_close_handle_scope(av->env, scope);
}

/* Get the Av of the next argument. Throws if it isn't one. */
static Av *arg_av_handle(Call *c)
{
    bool is_av = false;
    Av *av = NULL;

    if (!c->ok) {
        return NULL;
    }

    napi_value handle = c->args[c->next++];

    if (napi_check_object_type_tag(c->env, handle, &av_tag, &is_av) != napi_ok || !is_av) {
        napi_throw_type_error(c->env, NULL, "not a ToxAV handle");
        c->ok = false;
        return NULL;
    }

    if (napi_get_value_external(c->env, handle, (void **)&av) != napi_ok) {
        throw_last_error(c->env);
        c->ok = false;
        return NULL;
    }

    return av;
}

/* Get a live ToxAV. Throws ERR_USE_AFTER_CLOSE for a disposed one. */
static ToxAV *arg_av(Call *c)
{
    Av *av = arg_av_handle(c);

    if (av != NULL && av->av == NULL) {
        napi_throw_error(c->env, "ERR_USE_AFTER_CLOSE", "the ToxAV instance was disposed");
        c->ok = false;
    }

    return av != NULL ? av->av : NULL;
}

static napi_value js_toxav_new(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Instance *instance = arg_live_instance(&c);
    napi_value handle;

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_New err;
    ToxAV *toxav = toxav_new(instance->tox, &err);
    CHECK_ERROR(env, err, Toxav_Err_New, TOXAV_ERR_NEW_, toxav_err_new_to_string, "toxav_new");

    Av *av = (Av *)calloc(1, sizeof(Av));

    if (av == NULL) {
        toxav_kill(toxav);
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
        return NULL;
    }

    av->av = toxav;
    av->tox = instance->tox;
    av->instance = instance;
    av->env = env;
    instance->av = av;

    if (!new_queue(env, av)) {
        finalize_av(env, av, NULL);
        return NULL;
    }

    if (napi_create_external(env, av, finalize_av, NULL, &handle) != napi_ok) {
        finalize_av(env, av, NULL);
        throw_last_error(env);
        return NULL;
    }

    if (napi_type_tag_object(env, handle, &av_tag) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    toxav_callback_call(toxav, handle_call, av);
    toxav_callback_call_state(toxav, handle_call_state, av);
    toxav_callback_audio_bit_rate(toxav, handle_audio_bit_rate, av);
    toxav_callback_video_bit_rate(toxav, handle_video_bit_rate, av);
    toxav_callback_audio_receive_frame(toxav, handle_audio_receive_frame, av);
    toxav_callback_video_receive_frame(toxav, handle_video_receive_frame, av);
    return handle;
}

static napi_value js_toxav_kill(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Av *av = arg_av_handle(&c);

    if (av != NULL) {
        kill_av(av);
    }

    return NULL;
}

static napi_value js_toxav_iteration_interval(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    ToxAV *av = arg_av(&c);

    if (!c.ok) {
        return NULL;
    }

    return make_u32(env, toxav_iteration_interval(av));
}

/* Iterate, and return the events queued since the last iterate. */
static napi_value js_toxav_iterate(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 1);
    Av *av = arg_av_handle(&c);
    napi_value events;

    if (!c.ok) {
        return NULL;
    }

    if (av->av == NULL) {
        napi_throw_error(env, "ERR_USE_AFTER_CLOSE", "the ToxAV instance was disposed");
        return NULL;
    }

    toxav_iterate(av->av);

    if (napi_get_reference_value(env, av->events, &events) != napi_ok
        || napi_delete_reference(env, av->events) != napi_ok) {
        throw_last_error(env);
        return NULL;
    }

    av->events = NULL;
    return new_queue(env, av) ? events : NULL;
}

static napi_value js_toxav_call(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    Toxav_Bit_Rate audio_bit_rate = arg_u32(&c, "audioBitRate");
    Toxav_Bit_Rate video_bit_rate = arg_u32(&c, "videoBitRate");

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_Call err;
    toxav_call(av, friend_number, audio_bit_rate, video_bit_rate, &err);
    CHECK_ERROR(env, err, Toxav_Err_Call, TOXAV_ERR_CALL_, toxav_err_call_to_string, "toxav_call");
    return NULL;
}

static napi_value js_toxav_answer(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 4);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    Toxav_Bit_Rate audio_bit_rate = arg_u32(&c, "audioBitRate");
    Toxav_Bit_Rate video_bit_rate = arg_u32(&c, "videoBitRate");

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_Answer err;
    toxav_answer(av, friend_number, audio_bit_rate, video_bit_rate, &err);
    CHECK_ERROR(
        env, err, Toxav_Err_Answer, TOXAV_ERR_ANSWER_, toxav_err_answer_to_string, "toxav_answer");
    return NULL;
}

static napi_value js_toxav_call_control(napi_env env, napi_callback_info info)
{
    static const Toxav_Call_Control controls[] = {
        TOXAV_CALL_CONTROL_RESUME,
        TOXAV_CALL_CONTROL_PAUSE,
        TOXAV_CALL_CONTROL_CANCEL,
        TOXAV_CALL_CONTROL_MUTE_AUDIO,
        TOXAV_CALL_CONTROL_UNMUTE_AUDIO,
        TOXAV_CALL_CONTROL_HIDE_VIDEO,
        TOXAV_CALL_CONTROL_SHOW_VIDEO,
    };
    enum { CONTROL_COUNT = sizeof(controls) / sizeof(controls[0]) };
    const char *names[CONTROL_COUNT];

    for (size_t i = 0; i < CONTROL_COUNT; ++i) {
        names[i] = toxav_call_control_to_string(controls[i]);
    }

    Call c = call_start(env, info, 3);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    Toxav_Call_Control control
        = controls[arg_enum(&c, "control", "TOXAV_CALL_CONTROL_", names, CONTROL_COUNT)];

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_Call_Control err;
    toxav_call_control(av, friend_number, control, &err);
    CHECK_ERROR(env, err, Toxav_Err_Call_Control, TOXAV_ERR_CALL_CONTROL_,
        toxav_err_call_control_to_string, "toxav_call_control");
    return NULL;
}

static napi_value js_toxav_audio_set_bit_rate(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    Toxav_Bit_Rate bit_rate = arg_u32(&c, "bitRate");

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_Bit_Rate_Set err;
    toxav_audio_set_bit_rate(av, friend_number, bit_rate, &err);
    CHECK_ERROR(env, err, Toxav_Err_Bit_Rate_Set, TOXAV_ERR_BIT_RATE_SET_,
        toxav_err_bit_rate_set_to_string, "toxav_audio_set_bit_rate");
    return NULL;
}

static napi_value js_toxav_video_set_bit_rate(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 3);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    Toxav_Bit_Rate bit_rate = arg_u32(&c, "bitRate");

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_Bit_Rate_Set err;
    toxav_video_set_bit_rate(av, friend_number, bit_rate, &err);
    CHECK_ERROR(env, err, Toxav_Err_Bit_Rate_Set, TOXAV_ERR_BIT_RATE_SET_,
        toxav_err_bit_rate_set_to_string, "toxav_video_set_bit_rate");
    return NULL;
}

static napi_value js_toxav_audio_send_frame(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 5);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    size_t length;
    const int16_t *pcm = arg_int16s(&c, "pcm", &length);
    Toxav_Channels channels = arg_u8(&c, "channels");
    Toxav_Sampling_Rate sampling_rate = arg_u32(&c, "samplingRate");

    if (!c.ok) {
        return NULL;
    }

    /* The sample count is the length over the channels. */
    if (channels == 0) {
        return throw_tox_error(env, "Toxav_Err_Send_Frame", "toxav_audio_send_frame", "INVALID");
    }

    if (length % channels != 0) {
        napi_throw_range_error(env, NULL, "pcm must have the same number of samples per channel");
        return NULL;
    }

    Toxav_Err_Send_Frame err;
    toxav_audio_send_frame(
        av, friend_number, pcm, length / channels, channels, sampling_rate, &err);
    CHECK_ERROR(env, err, Toxav_Err_Send_Frame, TOXAV_ERR_SEND_FRAME_,
        toxav_err_send_frame_to_string, "toxav_audio_send_frame");
    return NULL;
}

static napi_value js_toxav_video_send_frame(napi_env env, napi_callback_info info)
{
    Call c = call_start(env, info, 7);
    ToxAV *av = arg_av(&c);
    Tox_Friend_Number friend_number = arg_u32(&c, "friendNumber");
    Toxav_Width width = arg_u16(&c, "width");
    Toxav_Height height = arg_u16(&c, "height");
    const size_t chroma_size = (size_t)(width / 2) * (height / 2);
    const uint8_t *y = arg_fixed(&c, "y", (size_t)width * height);
    const uint8_t *u = arg_fixed(&c, "u", chroma_size);
    const uint8_t *v = arg_fixed(&c, "v", chroma_size);

    if (!c.ok) {
        return NULL;
    }

    Toxav_Err_Send_Frame err;
    toxav_video_send_frame(av, friend_number, width, height, y, u, v, &err);
    CHECK_ERROR(env, err, Toxav_Err_Send_Frame, TOXAV_ERR_SEND_FRAME_,
        toxav_err_send_frame_to_string, "toxav_video_send_frame");
    return NULL;
}

bool define_toxav(napi_env env, napi_value exports)
{
    const napi_property_descriptor functions[] = {
        FUNCTION(toxav_new),
        FUNCTION(toxav_kill),
        FUNCTION(toxav_iteration_interval),
        FUNCTION(toxav_iterate),
        FUNCTION(toxav_call),
        FUNCTION(toxav_answer),
        FUNCTION(toxav_call_control),
        FUNCTION(toxav_audio_set_bit_rate),
        FUNCTION(toxav_video_set_bit_rate),
        FUNCTION(toxav_audio_send_frame),
        FUNCTION(toxav_video_send_frame),
    };
    return define_functions(env, exports, functions, sizeof(functions) / sizeof(functions[0]));
}
