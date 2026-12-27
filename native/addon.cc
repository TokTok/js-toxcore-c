/* SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright © 2026 The TokTok team.
 */

#include "bind.h"

namespace js {

/** Node calls this for all functions. The callback data is a `Function`. */
static napi_value call_function(napi_env env, napi_callback_info info) noexcept
{
    return run(env, [=] {
        std::array<napi_value, Call::max_args> args{};
        std::size_t count = args.size();
        void *data = nullptr;
        check(env, napi_get_cb_info(env, info, &count, args.data(), nullptr, &data));
        const Function &f = *static_cast<const Function *>(data);
        Call c(env, f.name, args);
        const napi_value result = f.call(c);

        if (c.tox != nullptr) {
            pass_on_logs(c);
        }

        return result;
    });
}

static napi_value init(napi_env env, napi_value exports)
{
    for (const auto &functions :
        {object_functions, tox_functions, toxav_functions, toxencryptsave_functions}) {
        for (const Function &f : functions) {
            set_property(env, exports, f.name,
                get<napi_create_function>(
                    env, f.name.data(), f.name.size(), call_function, const_cast<Function *>(&f)));
        }
    }

    for (const auto &constants : {tox_constants, toxencryptsave_constants}) {
        for (const Constant &constant : constants) {
            set_property(env, exports, constant.name, get<napi_create_uint32>(env, constant.value));
        }
    }

    /* TypeScript registers all classes here. */
    const napi_value classes = get<napi_create_object>(env);
    set_property(env, exports, "classes", classes);
    const auto finalize = [](napi_env env, void *data, void *) {
        napi_delete_reference(env, static_cast<napi_ref>(data));
    };
    check(env,
        napi_set_instance_data(
            env, get<napi_create_reference>(env, classes, 1U), finalize, nullptr));
    return exports;
}

}  // namespace js

NAPI_MODULE_INIT()
{
    return js::run(env, [=] { return js::init(env, exports); });
}
