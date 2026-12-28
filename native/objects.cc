/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include <tox/tox_events.h>

#include "bind.h"

namespace js {

static void set_options(Call &c, Tox_Options *options, napi_value object)
{
    for (const Option &option : tox_options) {
        const napi_value value = get_property(c.env, object, option.name);

        if (!is_undefined(c.env, value)) {
            c.option = option.name;
            option.set(c, options, value);
            c.option = {};
        }
    }
}

/** Keep a log message. Toxcore isn't done yet, so JavaScript can't have it now. */
static void keep_log(::Tox *, Tox_Log_Level level, const char *file, std::uint32_t line,
    const char *func, const char *message, void *tox)
{
    static_cast<Tox *>(tox)->logs.push_back({level, file, line, func, message});
}

static napi_value js_tox_new(Call &c)
{
    const napi_value object = c.arg(0);
    const napi_value given = c.arg(1);
    const auto tox = std::make_shared<Tox>();
    const Owned<tox_options_free> options(call_c<tox_options_new>(c));
    /* The getters of other options can free the savedata, so toxcore needs a copy. */
    tox_options_set_experimental_owned_data(options.get(), true);
    set_options(c, options.get(), given);

    /* If the Tox had a reference to the callback, neither would ever be collected. */
    const napi_value log = get_property(c.env, given, "logCallback");
    const napi_property_descriptor property
        = {"log", nullptr, nullptr, nullptr, nullptr, log, napi_default, nullptr};
    check(c.env, napi_define_properties(c.env, object, 1, &property));

    if (!is_undefined(c.env, log)) {
        if (get<napi_typeof>(c.env, log) != napi_function) {
            c.option = "logCallback";
            c.reject("a function");
        }

        tox_options_set_log_callback(options.get(), callback<keep_log>);
        tox_options_set_log_user_data(options.get(), tox.get());
    }

    Tox_Err_New error{};
    tox->ptr.reset(tox_new(options.get(), &error));
    c.tox = tox.get();
    c.tox_object = object;
    pass_on_logs(c);

    if (error != TOX_ERR_NEW_OK) {
        throw_error(c, error);
    }

    tox_events_init(tox->ptr.get());
    wrap(c.env, object, Tox::name, tox);
    return nullptr;
}

/** Return the events since the last time. */
static napi_value js_tox_events_iterate(Call &c)
{
    Tox::use(c, c.arg(0));
    ::Tox *const tox = alive(c, *c.tox);
    Event_Keys &keys = c.tox->keys;
    keys.before_iteration(tox);
    Tox_Err_Events_Iterate error{};
    const Owned<tox_events_free> events(tox_events_iterate(tox, nullptr, &error));

    if (error != TOX_ERR_EVENTS_ITERATE_OK) {
        throw_error(c, error);
    }

    keys.after_iteration(tox, events.get());
    const napi_value list = get<napi_create_array>(c.env);

    for (std::uint32_t i = 0; i < tox_events_get_size(events.get()); ++i) {
        const Tox_Event *const event = tox_events_get(events.get(), i);
        keys.next(tox, event);

        for (const Event make : tox_events) {
            if (const napi_value object = make(c, event)) {
                append(c.env, list, object);
            }
        }
    }

    return list;
}

static napi_value js_tox_kill(Call &c)
{
    const auto tox = unwrap<Tox>(c, c.arg(0));
    c.tox = tox.get();
    c.tox_object = c.args[0];

    if (const auto av = tox->av.lock()) {
        av->ptr.reset();
    }

    tox->ptr.reset();
    return nullptr;
}

static napi_value js_toxav_new(Call &c)
{
    const auto av = std::make_shared<ToxAV>();
    av->tox = unwrap<Tox>(c, c.arg(1));
    av->ptr.reset(call_c<toxav_new>(c, alive(c, *av->tox)));
    listen(*av);
    wrap(c.env, c.args[0], ToxAV::name, av);
    av->tox->av = av;
    return nullptr;
}

/** Return the events since the last time, also those from iterations of the Tox. */
static napi_value js_toxav_iterate(Call &c)
{
    ToxAV::read(c, c.arg(0));
    toxav_iterate(alive(c, *c.av));
    const napi_value list = get<napi_create_array>(c.env);

    for (const auto &make : std::exchange(c.av->events, {})) {
        append(c.env, list, make(c));
    }

    return list;
}

constexpr Function functions[] = {
    {"tox_new", js_tox_new},
    {"tox_events_iterate", js_tox_events_iterate},
    {"tox_kill", js_tox_kill},
    exists<"tox_exists", Tox>,
    {"toxav_new", js_toxav_new},
    {"toxav_iterate", js_toxav_iterate},
    dispose<ToxAV, toxav_kill>,
    exists<"toxav_exists", ToxAV>,
};

const std::span<const Function> object_functions = functions;

bool Tox::use(Call &c, napi_value object)
{
    Tox *const tox = unwrap<Tox>(c, object).get();
    alive(c, *tox);

    if (c.tox == nullptr) {
        c.tox = tox;
        c.tox_object = object;
    }

    return c.tox == tox;
}

std::tuple<> Tox::read(Call &c, napi_value value)
{
    use(c, value);
    return {};
}

std::tuple<> ToxAV::read(Call &c, napi_value value)
{
    c.av = unwrap<ToxAV>(c, value).get();
    alive(c, *c.av);
    c.tox = c.av->tox.get();
    c.tox_object = get_property(c.env, value, "tox");
    return {};
}

void pass_on_logs(const Call &c)
{
    if (c.tox->logs.empty()) {
        return;
    }

    const napi_value global = get<napi_get_global>(c.env);
    const napi_value queue = get_property(c.env, global, "queueMicrotask");
    const napi_value log = get_property(c.env, c.tox_object, "log");

    for (const Log_Message &message : std::exchange(c.tox->logs, {})) {
        const napi_value args[] = {
            global,
            Type<Tox_Log_Level>::make(c, message.level),
            make_string(c.env, message.file),
            get<napi_create_uint32>(c.env, message.line),
            make_string(c.env, message.func),
            make_string(c.env, message.message),
        };
        const napi_value call = get<napi_call_function>(
            c.env, log, get_property(c.env, log, "bind"), std::size(args), args);
        get<napi_call_function>(c.env, global, queue, std::size_t{1}, &call);
    }
}

}  // namespace js
