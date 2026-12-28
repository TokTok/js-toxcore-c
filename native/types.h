/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_TYPES_H
#define JS_TOXCORE_C_NATIVE_TYPES_H

#include <concepts>
#include <cstdint>
#include <limits>
#include <utility>
#include <vector>

#include "call.h"

namespace js {

/** The same type, except that C can take a pointer as `const`. */
template <class Provided, class Expected>
concept Exact_Arg = std::same_as<Provided, Expected>
    || (std::is_pointer_v<Provided>
        && std::same_as<const std::remove_pointer_t<Provided> *, Expected>);

template <class Provided, class Expected>
constexpr bool args_match = [] {
    if constexpr (std::tuple_size_v<Provided> > std::tuple_size_v<Expected>) {
        return false;
    } else {
        return []<std::size_t... I>(std::index_sequence<I...>) {
            return (Exact_Arg<std::tuple_element_t<I, Provided>, std::tuple_element_t<I, Expected>>
                && ...);
        }(std::make_index_sequence<std::tuple_size_v<Provided>>{});
    }
}();

/** Call a toxcore function and throw an exception if it fails. */
template <auto F, class Args>
auto apply_c(const Call &c, const Args &args)
{
    using T = Fn<F>;
    static_assert(
        std::tuple_size_v<Args> == T::arity - T::has_error && args_match<Args, typename T::Params>,
        "these aren't the parameters");

    if constexpr (!T::has_error) {
        return std::apply(F, args);
    } else {
        static_assert(name_at<typename T::Error, 0>() == "OK");
        typename T::Error error{};
        const auto result = std::apply([&](auto... a) { return F(a..., &error); }, args);

        if (error != typename T::Error{}) {
            throw_error(c, error);
        }

        return result;
    }
}

template <auto F>
auto call_c(const Call &c, auto... args)
{
    return apply_c<F>(c, std::tuple{args...});
}

/**
 * Converts values between C and JavaScript. `read` returns a tuple or array of
 * all arguments for C, `make` takes a C value, and `result` calls a C function
 * and makes its result. Our own types have these functions directly.
 */
template <class T>
struct Type : T { };

/** What `read` returns for a type. */
template <class T>
using Read = decltype(Type<T>::read(std::declval<Call &>(), napi_value()));

/** A result that the C function returns directly. */
template <class T>
struct Returned {
    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        static_assert(
            Exact_Arg<typename Fn<F>::Return, typename Fn<&Type<T>::make>::template Param<1>>,
            "that's not what C returns");
        return Type<T>::make(c, apply_c<F>(c, args));
    }
};

template <>
struct Type<bool> : Returned<bool> {
    static std::tuple<bool> read(const Call &c, napi_value value);
    static napi_value make(const Call &c, bool value)
    {
        return get<napi_get_boolean>(c.env, value);
    }
};

/** Read a number. Numbers in JavaScript are only exact up to 53 bits. */
std::uint64_t read_integer(const Call &c, napi_value value, std::uint64_t max);

template <std::unsigned_integral T>
struct Type<T> : Returned<T> {
    static std::tuple<T> read(const Call &c, napi_value value)
    {
        return {static_cast<T>(read_integer(c, value, std::numeric_limits<T>::max()))};
    }

    static napi_value make(const Call &c, T value)
    {
        return get<napi_create_uint32>(c.env, static_cast<std::uint32_t>(value));
    }
};

template <>
struct Type<std::uint64_t> : Returned<std::uint64_t> {
    static std::tuple<std::uint64_t> read(const Call &c, napi_value value);

    static napi_value make(const Call &c, std::uint64_t value)
    {
        return get<napi_create_bigint_uint64>(c.env, value);
    }
};

int read_member(Call &c, napi_value value, const Enum_Info &info);

template <Enum E>
struct Type<E> : Returned<E> {
    static std::tuple<E> read(Call &c, napi_value value)
    {
        return {static_cast<E>(read_member(c, value, info_of<E>))};
    }

    static napi_value make(const Call &c, E value)
    {
        return make_string(c.env, info_of<E>.name_of(static_cast<int>(value)));
    }
};

/** The flags of a bitmask, which is a set of names in JavaScript. */
template <Enum E>
struct Flags {
    std::uint32_t value;

    static napi_value make(const Call &c, Flags flags);
};

/** The length of something. That's a number in JavaScript, even if C uses 64 bits for it. */
struct Length {
    static std::tuple<std::size_t> read(const Call &c, napi_value value)
    {
        constexpr std::uint64_t max = std::numeric_limits<std::size_t>::max();
        return {static_cast<std::size_t>(
            read_integer(c, value, std::min(max, std::uint64_t{1} << 53)))};
    }

    static napi_value make(const Call &c, std::size_t value)
    {
        return get<napi_create_double>(c.env, static_cast<double>(value));
    }
};

template <class T>
concept Array_Element = std::same_as<T, std::uint8_t> || std::same_as<T, std::int16_t>;

template <Array_Element T>
constexpr napi_typedarray_type array_kind
    = std::same_as<T, std::uint8_t> ? napi_uint8_array : napi_int16_array;

template <Array_Element T>
constexpr std::string_view array_name = std::same_as<T, std::uint8_t> ? "Uint8Array" : "Int16Array";

std::pair<const void *, std::size_t> read_raw_array(
    const Call &c, napi_value value, napi_typedarray_type type, std::string_view name);
std::pair<napi_value, void *> make_raw_array(
    const Call &c, napi_typedarray_type type, std::size_t length, std::size_t element_size);

/** Read a typed array. Its data belongs to JavaScript and is never null. */
template <Array_Element T>
std::span<const T> read_array(
    const Call &c, napi_value value, std::string_view name = array_name<T>)
{
    const auto [data, length] = read_raw_array(c, value, array_kind<T>, name);
    return {static_cast<const T *>(data), length};
}

/** Make a typed array for C to write to. */
template <Array_Element T>
std::pair<napi_value, T *> make_array(const Call &c, std::size_t length)
{
    const auto [array, data] = make_raw_array(c, array_kind<T>, length, sizeof(T));
    return {array, static_cast<T *>(data)};
}

/** Call a function that writes `size` bytes to its last or first parameter. */
template <auto F>
napi_value get_bytes(const Call &c, const auto &args, std::size_t size)
{
    const auto [array, data] = make_array<std::uint8_t>(c, size);
    const std::tuple out{data};

    if constexpr (std::same_as<typename Fn<F>::template Param<0>, std::uint8_t *>) {
        apply_c<F>(c, std::tuple_cat(out, args));
    } else {
        apply_c<F>(c, std::tuple_cat(args, out));
    }

    return array;
}

/** A byte array with a length. JavaScript can also pass strings. We convert them to UTF-8. */
struct Bytes {
    static std::tuple<const std::uint8_t *, std::size_t> read(Call &c, napi_value value);
    static napi_value make(const Call &c, const std::uint8_t *data, std::size_t length);
};

template <Array_Element T>
struct Type<std::vector<T>> {
    static napi_value make(const Call &c, const std::vector<T> &data)
    {
        const auto [array, out] = make_array<T>(c, data.size());
        std::ranges::copy(data, out);
        return array;
    }
};

/** A C string. */
struct String {
    static std::tuple<const char *> read(Call &c, napi_value value);
};

/** Read a Uint8Array of exactly this size. */
const std::uint8_t *read_fixed(const Call &c, napi_value value, std::size_t size);

/** A byte array that always has this size, such as a key. */
template <std::size_t Size>
struct Fixed {
    static constexpr std::size_t size = Size;

    static std::tuple<const std::uint8_t *> read(const Call &c, napi_value value)
    {
        return {read_fixed(c, value, Size)};
    }

    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        return get_bytes<F>(c, args, Size);
    }

    static napi_value make(const Call &c, const std::uint8_t *data)
    {
        return Bytes::make(c, data, Size);
    }
};

/** An argument that can be undefined, which is NULL in C. */
template <class T>
struct Optional {
    static Read<T> read(Call &c, napi_value value)
    {
        return is_undefined(c.env, value) ? Read<T>{} : Type<T>::read(c, value);
    }
};

napi_value make_set(const Call &c, std::span<const std::string_view> names);

template <Enum E>
napi_value Flags<E>::make(const Call &c, Flags flags)
{
    std::vector<std::string_view> names;

    for (const Member &flag : flags_of<E>) {
        if ((flags.value & static_cast<std::uint32_t>(flag.value)) != 0) {
            names.push_back(flag.name);
        }
    }

    return make_set(c, names);
}

}  // namespace js

#endif /* JS_TOXCORE_C_NATIVE_TYPES_H */
