/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_CALL_H
#define JS_TOXCORE_C_NATIVE_CALL_H

#include <node_api.h>

#include <cstdint>
#include <deque>
#include <memory>
#include <new>
#include <string>

#include "names.h"

namespace js {

template <auto Free>
struct Deleter {
    void operator()(auto *p) const noexcept { Free(p); }
};

template <auto Free>
using Owned
    = std::unique_ptr<std::remove_pointer_t<typename Fn<Free>::template Param<0>>, Deleter<Free>>;

/** Thrown while a JavaScript exception is pending. We never let it reach C. */
struct Pending { };

/** Throw the JavaScript exception of a failed Node-API call. */
void check(napi_env env, napi_status status);

/** Run a function for C, which can't take exceptions. JavaScript throws them once we return. */
template <class F>
auto run(napi_env env, F function) noexcept -> decltype(function())
{
    try {
        return function();
    } catch (const Pending &) {
        /* The exception is already pending. */
    } catch (const std::bad_alloc &) {
        napi_throw_error(env, "ERR_MEMORY_ALLOCATION_FAILED", "out of memory");
    }

    return decltype(function())();
}

/** Call a Node-API function that returns a value in its last parameter. */
template <auto Function>
auto get(napi_env env, auto... args)
{
    using Out
        = std::remove_pointer_t<typename Fn<Function>::template Param<Fn<Function>::arity - 1>>;
    Out value{};
    check(env, Function(env, args..., &value));
    return value;
}

inline void append_str(std::string &out, std::string_view s) { out += s; }
inline void append_str(std::string &out, char c) { out += c; }

template <std::integral T>
    requires(!std::same_as<T, char>)
inline void append_str(std::string &out, T n)
{
    out += std::to_string(n);
}

inline std::string cat(const auto &...parts)
{
    std::string out;
    (append_str(out, parts), ...);
    return out;
}

inline napi_value make_string(napi_env env, std::string_view string)
{
    return get<napi_create_string_utf8>(env, string.data(), string.size());
}

inline napi_value get_property(napi_env env, napi_value object, std::string_view name)
{
    return get<napi_get_property>(env, object, make_string(env, name));
}

inline void set_property(napi_env env, napi_value object, std::string_view name, napi_value value)
{
    check(env, napi_set_property(env, object, make_string(env, name), value));
}

inline void append(napi_env env, napi_value array, napi_value value)
{
    check(env, napi_set_element(env, array, get<napi_get_array_length>(env, array), value));
}

inline bool is_undefined(napi_env env, napi_value value)
{
    return get<napi_typeof>(env, value) == napi_undefined;
}

/** Get a TypeScript class or the `open` function. */
napi_value get_class(napi_env env, std::string_view name);

template <class... Args>
napi_value construct(napi_env env, std::string_view name, Args... args)
{
    const std::array<napi_value, sizeof...(Args)> values = {args...};
    return get<napi_new_instance>(env, get_class(env, name), values.size(), values.data());
}

struct Tox;
struct ToxAV;

/** A call from JavaScript. */
struct Call {
    static constexpr std::size_t max_args = 8;

    const napi_env env;
    /** The name of the function, for error messages. */
    const std::string_view name;
    std::span<const napi_value> args;
    /** The argument we're reading, counted from 1. */
    std::size_t arg_index = 0;
    /** The name of the option we're reading. This is empty for arguments. */
    std::string_view option;
    /** The Tox instance and the JavaScript object for it. */
    Tox *tox = nullptr;
    napi_value tox_object = nullptr;
    ToxAV *av = nullptr;
    /** Strings that toxcore reads during this call. A deque never moves them. */
    std::deque<std::string> strings;

    Call(napi_env env, std::string_view name, std::span<const napi_value> args)
        : env(env)
        , name(name)
        , args(args)
    {
    }

    Call(const Call &) = delete;
    Call &operator=(const Call &) = delete;

    napi_value arg(std::size_t i)
    {
        arg_index = i + 1;
        return args[i];
    }

    /** Read a string, which then lives until the end of the call. */
    const std::string &read_string(napi_value value);
    /** Throw a TypeError that says what the last argument must be, or another error. */
    [[noreturn]] void reject(
        std::string_view expected, decltype(&napi_throw_error) error = napi_throw_type_error) const;
};

/** Throw an instance of the TypeScript class for an error of toxcore. */
[[noreturn]] void throw_error(const Call &c, const Enum_Info &type, int error);

template <Enum E>
[[noreturn]] void throw_error(const Call &c, E error)
{
    throw_error(c, info_of<E>, static_cast<int>(error));
}

/** Attach data to a JavaScript object. The garbage collector deletes both. */
void wrap(napi_env env, napi_value object, std::string_view name, std::shared_ptr<void> data);
std::shared_ptr<void> unwrap(const Call &c, napi_value object, std::string_view name);

template <class T>
std::shared_ptr<T> unwrap(const Call &c, napi_value object)
{
    return std::static_pointer_cast<T>(unwrap(c, object, T::name));
}

/** Get the C object. Throws if JavaScript disposed of it. */
template <class T>
auto *alive(const Call &c, const T &object)
{
    if (object.ptr == nullptr) {
        const std::string message = cat("the ", T::name, " was disposed");
        napi_throw_error(c.env, "ERR_USE_AFTER_CLOSE", message.c_str());
        throw Pending{};
    }

    return object.ptr.get();
}

}  // namespace js

#endif /* JS_TOXCORE_C_NATIVE_CALL_H */
