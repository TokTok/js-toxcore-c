/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#ifndef JS_TOXCORE_C_NATIVE_KEYS_H
#define JS_TOXCORE_C_NATIVE_KEYS_H

#include <tox/tox_events.h>

#include <cstdint>
#include <map>
#include <optional>
#include <vector>

#include "names.h"

namespace js {

/** A public key or an id. They all have the same size. */
using Key = std::array<std::uint8_t, TOX_PUBLIC_KEY_SIZE>;

/** Get the key that toxcore has for these numbers now. */
template <auto Get>
std::optional<Key> get_key(const ::Tox *tox, auto... numbers)
{
    Key key;
    bool found = false;

    if constexpr (Fn<Get>::has_error) {
        typename Fn<Get>::Error error{};
        found = Get(tox, numbers..., key.data(), &error);
    } else {
        found = Get(tox, numbers..., key.data());
    }

    return found ? std::optional(key) : std::nullopt;
}

/**
 * The keys of files and peers in events. Toxcore gives us their numbers after
 * the iteration, when they can already belong to something else.
 */
class Event_Keys {
public:
    void before_iteration(const ::Tox *tox);
    void after_iteration(const ::Tox *tox, const Tox_Events *events);
    /** Go to the next event of the iteration. */
    void next(const ::Tox *tox, const Tox_Event *event);

    /** Remember the key of a new file or group peer. */
    template <auto Get>
    Key add(const ::Tox *tox, std::uint32_t parent, std::uint32_t number)
    {
        return known[{name_of<Get>(), parent, number}]
            = get_key<Get>(tox, parent, number).value_or(Key());
    }

    /** Get the key of something in the current event. */
    template <auto Get>
    std::optional<Key> find(const ::Tox *tox, std::uint32_t parent, std::uint32_t number) const
    {
        /* A new file can have the number in the same iteration. Group peers are deleted last. */
        constexpr bool is_file = name_of<Get>() == "tox_file_get_file_id";
        const auto now = get_key<Get>(tox, parent, number);
        const auto found = known.find({name_of<Get>(), parent, number});
        return found != known.end() && (is_file || !now) ? found->second : now;
    }

private:
    struct Conference {
        std::vector<Key> peers;
        /** Changes to the peer list in the events that are still to come. */
        std::uint32_t changes = 0;
    };

    std::map<std::tuple<std::string_view, std::uint32_t, std::uint32_t>, Key> known;
    std::map<std::uint32_t, Conference> conferences;
};

template <>
std::optional<Key> Event_Keys::find<tox_conference_peer_get_public_key>(
    const ::Tox *tox, std::uint32_t conference, std::uint32_t peer) const;

}  // namespace js

#endif /* JS_TOXCORE_C_NATIVE_KEYS_H */
