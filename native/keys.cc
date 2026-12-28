/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "keys.h"

namespace js {

static std::vector<Key> conference_peers(const ::Tox *tox, std::uint32_t conference)
{
    std::vector<Key> peers;

    while (const auto key = get_key<tox_conference_peer_get_public_key>(
               tox, conference, static_cast<std::uint32_t>(peers.size()))) {
        peers.push_back(*key);
    }

    return peers;
}

void Event_Keys::before_iteration(const ::Tox *tox)
{
    conferences.clear();
    std::vector<std::uint32_t> numbers(tox_conference_get_chatlist_size(tox));
    tox_conference_get_chatlist(tox, numbers.data());

    for (const std::uint32_t number : numbers) {
        conferences[number].peers = conference_peers(tox, number);
    }
}

void Event_Keys::after_iteration(const ::Tox *tox, const Tox_Events *events)
{
    for (std::uint32_t i = 0; i < tox_events_get_size(events); ++i) {
        if (const auto *const event
            = tox_event_get_conference_peer_list_changed(tox_events_get(events, i))) {
            ++conferences[tox_event_conference_peer_list_changed_get_conference_number(event)]
                  .changes;
        }
    }

    for (auto &[number, conference] : conferences) {
        std::vector<Key> now = conference_peers(tox, number);

        /* New peers are added at the end. The numbers only change when someone leaves. */
        if (std::ranges::mismatch(conference.peers, now).in1 == conference.peers.end()) {
            conference = {std::move(now), 0};
        }
    }
}

void Event_Keys::next(const ::Tox *tox, const Tox_Event *event)
{
    if (const auto *const file = tox_event_get_file_recv(event)) {
        add<tox_file_get_file_id>(tox, tox_event_file_recv_get_friend_number(file),
            tox_event_file_recv_get_file_number(file));
    } else if (const auto *const peer = tox_event_get_group_peer_join(event)) {
        add<tox_group_peer_get_public_key>(tox, tox_event_group_peer_join_get_group_number(peer),
            tox_event_group_peer_join_get_peer_id(peer));
    } else if (const auto *const change = tox_event_get_conference_peer_list_changed(event)) {
        const std::uint32_t number
            = tox_event_conference_peer_list_changed_get_conference_number(change);
        Conference &conference = conferences[number];

        /* Toxcore doesn't tell us about the peers between two changes. */
        if (conference.changes > 1) {
            conference = {{}, conference.changes - 1};
        } else {
            conference = {conference_peers(tox, number), 0};
        }
    }
}

template <>
std::optional<Key> Event_Keys::find<tox_conference_peer_get_public_key>(
    const ::Tox *, std::uint32_t conference, std::uint32_t peer) const
{
    const auto found = conferences.find(conference);

    if (found == conferences.end() || peer >= found->second.peers.size()) {
        return std::nullopt;
    }

    return found->second.peers[peer];
}

}  // namespace js
