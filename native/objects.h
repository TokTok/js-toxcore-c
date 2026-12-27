/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_OBJECTS_H
#define JS_TOXCORE_C_NATIVE_OBJECTS_H

#include <tox/tox.h>
#include <tox/toxav.h>

#include <functional>

#include "keys.h"
#include "types.h"

namespace js {

struct Log_Message {
    Tox_Log_Level level;
    std::string file;
    std::uint32_t line;
    std::string func;
    std::string message;
};

struct Tox {
    static constexpr std::string_view name = "Tox";
    static constexpr std::size_t depth = 0;

    /** Log messages are passed to JavaScript at the end of the call. */
    std::vector<Log_Message> logs;
    std::weak_ptr<ToxAV> av;
    Event_Keys keys;
    /* C++ destroys the last member first. `tox_kill` can still write to `logs`. */
    Owned<tox_kill> ptr;

    /** Use a Tox for the call. Returns false if there already is a different one. */
    static bool use(Call &c, napi_value object);
    static std::tuple<> read(Call &c, napi_value value);
};

struct ToxAV {
    static constexpr std::string_view name = "ToxAV";

    /** The Tox needs to live longer than the ToxAV. */
    std::shared_ptr<Tox> tox;
    /** Events since the last iteration. */
    std::vector<std::function<napi_value(Call &)>> events;
    Owned<toxav_kill> ptr;

    static std::tuple<> read(Call &c, napi_value value);
};

/** An object that doesn't belong to a Tox, such as a pass key. */
template <Literal Name, auto Free>
struct Object : Returned<Object<Name, Free>> {
    static constexpr std::string_view name = Name;

    Owned<Free> ptr;

    static auto read(const Call &c, napi_value value)
    {
        return std::tuple{alive(c, *unwrap<Object>(c, value))};
    }

    static napi_value make(const Call &c, typename Owned<Free>::pointer pointer)
    {
        Owned<Free> owned(pointer);
        const napi_value object = construct(c.env, Name);
        const auto data = std::make_shared<Object>();
        data->ptr = std::move(owned);
        wrap(c.env, object, Name, data);
        return object;
    }
};

/**
 * Something with a number in toxcore, such as a friend. Toxcore can give the
 * number to something else, so we also keep a key.
 */
template <Literal Name, auto Get_Key, class C_Key, class Parent>
struct Handle {
    static_assert(C_Key::size == sizeof(Key));
    using Number = std::uint32_t;

    /** How many numbers toxcore needs to find this. A parent's number comes first. */
    static constexpr std::size_t depth = Parent::depth + 1;
    using Numbers = std::array<Number, depth>;

    /** Toxcore never uses this number. All functions return a "not found" error for it. */
    static constexpr Number nothing = std::numeric_limits<Number>::max();

    /** Get the key that toxcore has for these numbers now. */
    static std::optional<Key> find(const ::Tox *tox, const Numbers &numbers)
    {
        return std::apply(
            [tox](auto... number) { return get_key<Get_Key>(tox, number...); }, numbers);
    }

    /** Get the key of a new object. */
    static Key add(const Call &c, const Numbers &numbers)
    {
        if constexpr (depth == 2) {
            return c.tox->keys.add<Get_Key>(c.tox->ptr.get(), numbers[0], numbers[1]);
        } else {
            return find(c.tox->ptr.get(), numbers).value_or(Key());
        }
    }

    /** Get the key at the time of the current event. */
    static Key find_in_event(const Call &c, const Numbers &numbers)
    {
        if constexpr (depth == 2) {
            return c.tox->keys.find<Get_Key>(c.tox->ptr.get(), numbers[0], numbers[1])
                .value_or(Key());
        } else {
            return find(c.tox->ptr.get(), numbers).value_or(Key());
        }
    }

    static Numbers read(Call &c, napi_value object)
    {
        if (!get<napi_instanceof>(c.env, object, get_class(c.env, Name))) {
            c.reject(cat("a ", Name));
        }

        /* These are private in TypeScript. Only the `open` function can access them. */
        const napi_value open = get_class(c.env, "open");
        const napi_value parts
            = get<napi_call_function>(c.env, open, open, std::size_t{1}, &object);
        const napi_value parent = get<napi_get_element>(c.env, parts, 0U);
        Numbers numbers;
        bool found = true;

        if constexpr (depth == 1) {
            found = Tox::use(c, parent);
        } else {
            std::ranges::copy(Parent::read(c, parent), numbers.begin());
        }

        std::tie(numbers.back()) = Type<Number>::read(c, get<napi_get_element>(c.env, parts, 1U));
        const auto [data] = C_Key::read(c, get<napi_get_element>(c.env, parts, 2U));
        const auto key = find(alive(c, *c.tox), numbers);

        if (!found || !key || !std::ranges::equal(*key, std::span(data, C_Key::size))) {
            numbers.back() = nothing;
        }

        return numbers;
    }

    static napi_value make(const Call &c, napi_value parent, Number number, const Key &key)
    {
        return construct(
            c.env, Name, parent, Type<Number>::make(c, number), C_Key::make(c, key.data()));
    }
};

}  // namespace js

#endif /* JS_TOXCORE_C_NATIVE_OBJECTS_H */
