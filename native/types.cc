/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "types.h"

#include <cmath>

namespace js {

std::tuple<bool> Type<bool>::read(const Call &c, napi_value value)
{
    bool boolean = false;

    if (napi_get_value_bool(c.env, value, &boolean) != napi_ok) {
        c.reject("a boolean");
    }

    return {boolean};
}

std::uint64_t read_integer(const Call &c, napi_value value, std::uint64_t max)
{
    double number = 0;

    if (napi_get_value_double(c.env, value, &number) != napi_ok) {
        c.reject("a number");
    }

    /* NaN isn't in the range either. */
    if (!(number >= 0 && number <= static_cast<double>(max)) || number != std::floor(number)) {
        c.reject(cat("an integer from 0 to ", max), napi_throw_range_error);
    }

    return static_cast<std::uint64_t>(number);
}

std::tuple<std::uint64_t> Type<std::uint64_t>::read(const Call &c, napi_value value)
{
    std::uint64_t number = 0;
    bool lossless = false;

    if (napi_get_value_bigint_uint64(c.env, value, &number, &lossless) != napi_ok || !lossless) {
        c.reject("a bigint from 0 to 2n ** 64n - 1n");
    }

    return {number};
}

int read_member(Call &c, napi_value value, const Enum_Info &info)
{
    const std::string_view name = c.read_string(value);
    std::string expected;

    for (const Member &member : info.members) {
        if (member.name == name) {
            return member.value;
        }

        expected += cat(expected.empty() ? "\"" : " or \"", member.name, '"');
    }

    c.reject(expected, napi_throw_range_error);
}

napi_value make_set(const Call &c, std::span<const std::string_view> names)
{
    const napi_value array = get<napi_create_array>(c.env);

    for (const std::string_view name : names) {
        append(c.env, array, make_string(c.env, name));
    }

    const napi_value set = get_property(c.env, get<napi_get_global>(c.env), "Set");
    return get<napi_new_instance>(c.env, set, std::size_t{1}, &array);
}

std::pair<const void *, std::size_t> read_raw_array(
    const Call &c, napi_value value, napi_typedarray_type type, std::string_view name)
{
    /* Node-API may return NULL for empty typed arrays, but toxcore treats NULL as absent. */
    static constexpr std::uint64_t nothing = 0;
    napi_typedarray_type actual{};
    std::size_t length = 0;
    void *data = nullptr;
    const napi_status status
        = napi_get_typedarray_info(c.env, value, &actual, &length, &data, nullptr, nullptr);

    if (status != napi_ok || actual != type) {
        c.reject(cat("a ", name));
    }

    return {data != nullptr ? data : &nothing, length};
}

std::pair<napi_value, void *> make_raw_array(
    const Call &c, napi_typedarray_type type, std::size_t length, std::size_t element_size)
{
    /* Toxcore requires a non-null output buffer even when `length` is 0. */
    static std::uint64_t nowhere;
    void *data = nullptr;
    const napi_value buffer = get<napi_create_arraybuffer>(c.env, length * element_size, &data);
    return {get<napi_create_typedarray>(c.env, type, length, buffer, std::size_t{0}),
        length != 0 ? data : &nowhere};
}

napi_value Bytes::make(const Call &c, const std::uint8_t *data, std::size_t length)
{
    const auto [array, out] = make_array<std::uint8_t>(c, length);
    std::copy_n(data, length, out);
    return array;
}

std::tuple<const std::uint8_t *, std::size_t> Bytes::read(Call &c, napi_value value)
{
    if (get<napi_typeof>(c.env, value) != napi_string) {
        const auto span = read_array<std::uint8_t>(c, value, "string or Uint8Array");
        return {span.data(), span.size()};
    }

    const std::string &text = c.read_string(value);
    return {reinterpret_cast<const std::uint8_t *>(text.data()), text.size()};
}

std::tuple<const char *> String::read(Call &c, napi_value value)
{
    const std::string &string = c.read_string(value);

    if (string.find('\0') != std::string::npos) {
        c.reject("a string without NUL characters", napi_throw_range_error);
    }

    return {string.c_str()};
}

const std::uint8_t *read_fixed(const Call &c, napi_value value, std::size_t size)
{
    const auto span = read_array<std::uint8_t>(c, value);

    if (span.size() != size) {
        c.reject(cat(size, " bytes long"), napi_throw_range_error);
    }

    return span.data();
}

}  // namespace js
