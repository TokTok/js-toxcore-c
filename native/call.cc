/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "call.h"

namespace js {

/** Random numbers from uuidgen. */
constexpr napi_type_tag tag = {0xea27fa2968564f39, 0xaee9678467b9f7b1};

struct Wrapped {
    std::string_view name;
    std::shared_ptr<void> data;
};

void check(napi_env env, napi_status status)
{
    if (status == napi_ok) {
        return;
    }

    const napi_extended_error_info *info = nullptr;
    napi_get_last_error_info(env, &info);
    /* The next call already clears this. */
    const char *const message = info->error_message;
    bool pending = false;
    napi_is_exception_pending(env, &pending);

    if (!pending) {
        napi_throw_error(env, nullptr, message);
    }

    throw Pending{};
}

napi_value get_class(napi_env env, std::string_view name)
{
    const auto classes = static_cast<napi_ref>(get<napi_get_instance_data>(env));
    return get_property(env, get<napi_get_reference_value>(env, classes), name);
}

const std::string &Call::read_string(napi_value value)
{
    std::size_t length = 0;

    if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) {
        reject("a string");
    }

    std::string &string = strings.emplace_back(length, '\0');
    /* This also writes a NUL, for which std::string has room. */
    check(env, napi_get_value_string_utf8(env, value, string.data(), length + 1, &length));
    return string;
}

void Call::reject(std::string_view expected, decltype(&napi_throw_error) error) const
{
    const std::string what = option.empty() ? cat("argument ", arg_index) : std::string(option);
    const std::string message = cat(name, ": ", what, " must be ", expected);
    error(env, nullptr, message.c_str());
    throw Pending{};
}

void throw_error(const Call &c, const Enum_Info &type, int error)
{
    /* `FriendAddError` for `Tox_Err_Friend_Add` and `AvNewError` for `Toxav_Err_New`. */
    std::string name(type.name.substr(type.name.find("Err_") + 4));
    std::erase(name, '_');
    check(c.env,
        napi_throw(c.env,
            construct(c.env, cat(type.name.starts_with("Toxav_") ? "Av" : "", name, "Error"),
                make_string(c.env, type.name_of(error)), make_string(c.env, c.name))));
    throw Pending{};
}

void wrap(napi_env env, napi_value object, std::string_view name, std::shared_ptr<void> data)
{
    auto wrapped = std::make_unique<Wrapped>(name, std::move(data));
    const auto finalize = [](napi_env, void *p, void *) { delete static_cast<Wrapped *>(p); };
    check(env, napi_type_tag_object(env, object, &tag));
    check(env, napi_wrap(env, object, wrapped.get(), finalize, nullptr, nullptr));
    wrapped.release();
}

std::shared_ptr<void> unwrap(const Call &c, napi_value object, std::string_view name)
{
    bool tagged = false;

    if (napi_check_object_type_tag(c.env, object, &tag, &tagged) == napi_ok && tagged) {
        const auto &wrapped = *static_cast<const Wrapped *>(get<napi_unwrap>(c.env, object));

        if (wrapped.name == name) {
            return wrapped.data;
        }
    }

    c.reject(cat("a ", name));
}

}  // namespace js
