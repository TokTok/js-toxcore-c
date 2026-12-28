/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "bind.h"

namespace js {

napi_value make_event(const Call &c, std::string_view type)
{
    const napi_value event = get<napi_create_object>(c.env);
    set_property(c.env, event, "type", make_string(c.env, type));
    return event;
}

std::vector<std::uint8_t> copy_plane(
    const std::uint8_t *data, std::size_t width, std::ptrdiff_t stride, std::size_t height)
{
    std::vector<std::uint8_t> plane(width * height);

    for (std::size_t row = 0; row < height; ++row) {
        std::copy_n(
            data + static_cast<std::ptrdiff_t>(row) * stride, width, plane.data() + row * width);
    }

    return plane;
}

}  // namespace js
