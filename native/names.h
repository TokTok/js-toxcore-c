/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_NAMES_H
#define JS_TOXCORE_C_NATIVE_NAMES_H

#include <algorithm>
#include <array>
#include <bit>
#include <span>
#include <string_view>
#include <tuple>
#include <type_traits>
#include <utility>

namespace js {

/* We get the names of functions and enum values from the compiler. */

/** A string literal as a template argument. */
template <std::size_t N>
struct Literal {
    char chars[N];

    consteval Literal(const char (&text)[N]) { std::copy_n(text, N, chars); }
    constexpr operator std::string_view() const { return {chars, N - 1}; }
};

/** Get the text after `key` in a `__PRETTY_FUNCTION__`. */
constexpr std::string_view described(std::string_view description, std::string_view key)
{
    description.remove_prefix(description.find(key) + key.size());
    description.remove_prefix(description.starts_with('&') ? 1 : 0);
    return description.substr(0, description.find_first_of(";,]"));
}

/** The name of a function or an enum value. */
template <auto Constant>
constexpr std::string_view name_of()
{
    return described(__PRETTY_FUNCTION__, "Constant = ");
}

template <class Type>
constexpr std::string_view type_name()
{
    return described(__PRETTY_FUNCTION__, "Type = ");
}

template <class T>
concept Enum = std::is_enum_v<T>;

struct Member {
    std::string_view name;
    int value;
};

struct Enum_Info {
    /** The name in C: `Tox_User_Status`. */
    std::string_view name;
    std::span<const Member> members;

    constexpr std::string_view name_of(int value) const
    {
        const auto found = std::ranges::find(members, value, &Member::value);
        return found == members.end() ? "UNKNOWN" : found->name;
    }
};

/** Get the name of an enum value. This is empty if the enum doesn't have the number. */
template <Enum E, int Value>
consteval std::string_view name_at()
{
    /* Not all compilers accept other numbers here. The rest write `(Tox_Connection)7`. */
    if constexpr (requires { name_of<std::bit_cast<E>(Value)>(); }) {
        constexpr std::string_view name = name_of<std::bit_cast<E>(Value)>();

        /* Remove the name of the enum from `TOX_USER_STATUS_AWAY`. */
        if (!name.starts_with('(')) {
            return name.substr(type_name<E>().size() + 1);
        }
    }

    return "";
}

template <Enum E, int Count = 0>
consteval int count_members()
{
    if constexpr (name_at<E, Count>().empty()) {
        return Count;
    } else {
        return count_members<E, Count + 1>();
    }
}

/** All values of an enum. They need to start at 0 and have no gaps. */
template <Enum E>
constexpr auto members_of = []<int... Values>(std::integer_sequence<int, Values...>) {
    return std::array{Member{name_at<E, Values>(), Values}...};
}(std::make_integer_sequence<int, count_members<E>()>{});

template <Enum E, int Count = 0>
consteval int count_flags()
{
    if constexpr (name_at<E, 1 << Count>().empty()) {
        return Count;
    } else {
        return count_flags<E, Count + 1>();
    }
}

/** All flags of a bitmask enum. They need to start at 1 and have no gaps. */
template <Enum E>
constexpr auto flags_of = []<int... Bit>(std::integer_sequence<int, Bit...>) {
    return std::array{Member{name_at<E, 1 << Bit>(), 1 << Bit}...};
}(std::make_integer_sequence<int, count_flags<E>()>{});

template <Enum E>
constexpr Enum_Info info_of = {type_name<E>(), members_of<E>};

/** The signature of a C function. The last parameter can be for the error. */
template <class>
struct Fn_Traits;

template <class R, class... P>
struct Fn_Traits<R (*)(P...)> {
    using Return = R;
    using Params = std::tuple<P...>;
    static constexpr std::size_t arity = sizeof...(P);

    template <std::size_t I>
    using Param = std::tuple_element_t<I, Params>;

    using First_Pointee = std::remove_const_t<
        std::remove_pointer_t<std::tuple_element_t<0, std::tuple<P..., void>>>>;
    using Last = std::tuple_element_t<arity, std::tuple<void, P...>>;
    using Error = std::remove_pointer_t<Last>;
    static constexpr bool has_error = std::is_pointer_v<Last> && Enum<Error>;
};

template <auto F>
using Fn = Fn_Traits<decltype(F)>;

}  // namespace js

#endif /* JS_TOXCORE_C_NATIVE_NAMES_H */
