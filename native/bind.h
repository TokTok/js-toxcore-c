/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_BIND_H
#define JS_TOXCORE_C_NATIVE_BIND_H

#include <tox/tox_event.h>

#include "objects.h"

namespace js {

/* Tables of functions, options and events. The compiler checks each entry against the C function.
 */

struct Function {
    std::string_view name;
    napi_value (*call)(Call &c);
};

struct Constant {
    std::string_view name;
    std::uint32_t value;
};

/** An option of a new Tox. */
struct Option {
    std::string_view name;
    void (*set)(Call &c, Tox_Options *options, napi_value value);
};

/** Make an event for JavaScript. Returns null if it has another type. */
using Event = napi_value (*)(Call &c, const Tox_Event *event);

/** Calculate the size of an array from the arguments, unless it's constant. */
template <auto Size>
std::size_t size_from(const auto &args)
{
    if constexpr (std::integral<decltype(Size)>) {
        return Size;
    } else {
        constexpr auto wide = [](auto arg) {
            if constexpr (std::integral<decltype(arg)>) {
                return static_cast<std::int64_t>(arg);
            } else {
                return arg;
            }
        };
        const std::int64_t size
            = std::apply([wide](const auto &...arg) { return Size(wide(arg)...); }, args);
        return static_cast<std::size_t>(std::max<std::int64_t>(size, 0));
    }
}

/** A typed array with a minimum size. C doesn't get the actual size. */
template <Array_Element T, auto Size>
struct Sized_Array {
    std::span<const T> data;
    std::size_t arg_index;

    static std::tuple<Sized_Array> read(const Call &c, napi_value value)
    {
        return {Sized_Array{read_array<T>(c, value), c.arg_index}};
    }

    const T *check(Call &c, const auto &args) const
    {
        const std::size_t size = size_from<Size>(args);

        if (data.size() < size) {
            c.arg_index = arg_index;
            c.reject(cat("at least ", size, " elements long"), napi_throw_range_error);
        }

        return data.data();
    }
};

/** Check an argument after reading all of them. */
auto checked(Call &c, const auto &arg, const auto &args)
{
    if constexpr (requires { arg.check(c, args); }) {
        return arg.check(c, args);
    } else {
        return arg;
    }
}

template <auto F, class>
struct Binding;

template <auto F, class R, class... Args>
struct Binding<F, R(Args...)> {
    static_assert(sizeof...(Args) <= Call::max_args, "that's too many");

    static napi_value call(Call &c)
    {
        const auto read = [&]<std::size_t... I>(std::index_sequence<I...>) {
            /* Braces read the arguments in order. */
            const std::tuple<Read<Args>...> parts{Type<Args>::read(c, c.arg(I))...};
            return std::apply([](auto... part) { return std::tuple_cat(part...); }, parts);
        }(std::index_sequence_for<Args...>{});

        if constexpr (std::same_as<typename Fn<F>::First_Pointee, ::Tox>) {
            return call(c, std::tuple_cat(std::tuple{alive(c, *c.tox)}, read));
        } else if constexpr (std::same_as<typename Fn<F>::First_Pointee, ::ToxAV>) {
            return call(c, std::tuple_cat(std::tuple{alive(c, *c.av)}, read));
        } else {
            return call(c, read);
        }
    }

    static napi_value call(Call &c, const auto &read)
    {
        const auto args = std::apply(
            [&](const auto &...arg) { return std::tuple{checked(c, arg, read)...}; }, read);

        if constexpr (std::is_void_v<R>) {
            using C_Return = typename Fn<F>::Return;
            static_assert(
                std::is_void_v<C_Return> || (Fn<F>::has_error && std::same_as<C_Return, bool>),
                "the result would be lost");
            apply_c<F>(c, args);
            return nullptr;
        } else {
            return Type<R>::template result<F>(c, args);
        }
    }
};

/** Bind a C function to its signature in JavaScript. */
template <auto F, class Signature>
constexpr Function bind = {name_of<F>(), Binding<F, Signature>::call};

/** Check whether an object still exists in toxcore. */
template <Literal Name, class T>
constexpr Function exists = {
    Name,
    [](Call &c) {
        if constexpr (requires { T::nothing; }) {
            return Type<bool>::make(c, T::read(c, c.arg(0)).back() != T::nothing);
        } else {
            return Type<bool>::make(c, unwrap<T>(c, c.arg(0))->ptr != nullptr);
        }
    },
};

/** Free a C object early. Doing this twice is fine. */
template <class T, auto Free>
constexpr Function dispose = {
    name_of<Free>(),
    [](Call &c) -> napi_value {
        unwrap<T>(c, c.arg(0))->ptr.reset();
        return nullptr;
    },
};

/** A byte array result. Call `Get_Size` to find out how long it is. */
template <auto Get_Size>
struct Sized {
    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        return get_bytes<F>(c, args, apply_c<Get_Size>(c, args));
    }
};

/** A byte array result with a size that depends on the arguments. */
template <auto Size>
struct Buffer {
    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        return get_bytes<F>(c, args, size_from<Size>(args));
    }
};

/** Return a new object. The parent is the first argument. */
template <class T>
struct New {
    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        typename T::Numbers numbers;
        [&]<std::size_t... I>(std::index_sequence<I...>) {
            ((numbers[I] = std::get<I + 1>(args)), ...);
        }(std::make_index_sequence<T::depth - 1>{});
        numbers.back() = apply_c<F>(c, args);
        return T::make(c, c.args[0], numbers.back(), T::add(c, numbers));
    }
};

/** The object that has a number now. The C function returns its key. */
template <class T>
struct By_Number {
    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        Key key;
        apply_c<F>(c, std::tuple_cat(args, std::tuple{key.data()}));
        return T::make(c, c.args[0], std::get<T::depth>(args), key);
    }
};

/** Everything of a kind that a Tox has. `Get_Size` tells how many there are. */
template <class T, auto Get_Size>
struct List {
    template <auto F>
    static napi_value result(const Call &c, const auto &args)
    {
        std::vector<typename T::Number> numbers(apply_c<Get_Size>(c, args));
        apply_c<F>(c, std::tuple_cat(args, std::tuple{numbers.data()}));
        const napi_value list = get<napi_create_array>(c.env);

        for (const typename T::Number number : numbers) {
            append(c.env, list,
                T::make(c, c.args[0], number, T::find(alive(c, *c.tox), {number}).value_or(Key())));
        }

        return list;
    }
};

template <auto Set, class T>
void set_option(Call &c, Tox_Options *options, napi_value value)
{
    const auto args = std::tuple_cat(std::tuple{options}, Type<T>::read(c, value));

    if constexpr (std::same_as<typename Fn<Set>::Return, bool>) {
        if (!std::apply(Set, args)) {
            throw_error(c, TOX_ERR_NEW_MALLOC);
        }
    } else {
        std::apply(Set, args);
    }
}

template <Literal Name, auto Set, class T = typename Fn<Set>::template Param<1>>
constexpr Option option = {Name, set_option<Set, T>};

/** Make an event without properties. */
napi_value make_event(const Call &c, std::string_view type);

/** Objects in the current event. Groups always come before peers. */
struct Parents {
    std::array<napi_value, 3> objects;
    std::array<std::uint32_t, 2> numbers;
};

/** A property of an event. The getters read it from the C event. */
template <Literal Name, class T, auto... Get>
struct Property {
    static napi_value make(const Call &c, const auto *event, Parents &parents)
    {
        if constexpr (requires { T::depth; }) {
            parents.numbers[T::depth - 1] = (Get(event), ...);
            typename T::Numbers numbers;
            std::copy_n(parents.numbers.begin(), T::depth, numbers.begin());
            return parents.objects[T::depth] = T::make(c, parents.objects[T::depth - 1],
                       numbers.back(), T::find_in_event(c, numbers));
        } else {
            return Type<T>::make(c, Get(event)...);
        }
    }

    static void set(const Call &c, napi_value object, const auto *event, Parents &parents)
    {
        set_property(c.env, object, Name, make(c, event, parents));
    }
};

/** An event with this type. The getter returns null for all others. */
template <Literal Name, auto Get, class... Properties>
constexpr Event event = [](Call &c, const Tox_Event *given) -> napi_value {
    const auto *const event = Get(given);

    if (event == nullptr) {
        return nullptr;
    }

    const napi_value object = make_event(c, Name);
    Parents parents = {{c.tox_object}, {}};
    (Properties::set(c, object, event, parents), ...);
    return object;
};

/** A property of an event that we keep until the next iteration. */
template <Literal Name, class T>
struct Kept {
    T value;

    void set(const Call &c, napi_value object) const
    {
        set_property(c.env, object, Name, Type<T>::make(c, value));
    }
};

template <Literal Name, class T>
Kept<Name, T> keep(T value)
{
    return {std::move(value)};
}

/** An object in an event of a ToxAV. */
template <class T>
struct Found {
    typename T::Number number;
    Key key;

    Found(void *av, typename T::Number number)
        : number(number)
        , key(T::find(static_cast<ToxAV *>(av)->tox->ptr.get(), {number}).value_or(Key()))
    {
    }

    static napi_value make(const Call &c, const Found &found)
    {
        return T::make(c, c.tox_object, found.number, found.key);
    }
};

/** Copy a plane of a video frame. The rows can have some padding in C. */
std::vector<std::uint8_t> copy_plane(
    const std::uint8_t *data, std::size_t width, std::ptrdiff_t stride, std::size_t height);

template <Array_Element T>
std::vector<T> copy_array(const T *data, std::size_t length)
{
    return {data, data + length};
}

/** Keep an event of a ToxAV until its next iteration. */
template <Literal Name>
void add_event(void *av, auto... kept)
{
    static_cast<ToxAV *>(av)->events.push_back([=](Call &c) {
        const napi_value object = make_event(c, Name);
        (kept.set(c, object), ...);
        return object;
    });
}

/** Make a callback for C, which can't take exceptions. */
template <auto F>
constexpr auto callback = [](auto... args) noexcept {
    try {
        F(args...);
    } catch (const std::bad_alloc &) {
        /*
         * If we are out of memory here, a missing event or log message is probably the least
         * of our worries.
         */
    }
};

extern const std::span<const Function> object_functions;
void pass_on_logs(const Call &c);

/* apigen writes the rest. */
extern const std::span<const Function> tox_functions;
extern const std::span<const Option> tox_options;
extern const std::span<const Event> tox_events;
extern const std::span<const Constant> tox_constants;
extern const std::span<const Function> toxav_functions;
void listen(ToxAV &av);
extern const std::span<const Function> toxencryptsave_functions;
extern const std::span<const Constant> toxencryptsave_constants;

}  // namespace js

#endif /* JS_TOXCORE_C_NATIVE_BIND_H */
