# Node-API addons, built with the runtime library by our patch of
# nitro-ui-runtime. Each library is named after the specifier of the addon:
# js-toxcore-c/build/Release/toxcore.node is in libjs-toxcore-c--toxcore.so.
# Gradle builds the targets listed in nitroUINodeAddons in gradle.properties.

set(JS_TOXCORE_C "${CMAKE_CURRENT_LIST_DIR}/../node_modules/js-toxcore-c")
# A static toxcore for each ABI, in TOXCORE_ANDROID/ABI.
set(TOXCORE_PREFIX "$ENV{TOXCORE_ANDROID}/${ANDROID_ABI}")
if(NOT EXISTS "${TOXCORE_PREFIX}/lib/libtoxcore.a")
  message(FATAL_ERROR "There is no toxcore in ${TOXCORE_PREFIX}: run in android/shell.nix, or set TOXCORE_ANDROID.")
endif()

file(GLOB JS_TOXCORE_C_SOURCES CONFIGURE_DEPENDS "${JS_TOXCORE_C}/native/*.c")
add_library(js-toxcore-c--toxcore SHARED ${JS_TOXCORE_C_SOURCES})
target_compile_definitions(js-toxcore-c--toxcore PRIVATE NAPI_VERSION=8)
target_compile_options(js-toxcore-c--toxcore PRIVATE -std=c11 -Wall -Wextra -Werror)
target_include_directories(js-toxcore-c--toxcore PRIVATE
  "${TOXCORE_PREFIX}/include" "${NITRO_HERMES}/hermes/include/hermes/napi")
# libhermesvm.so has the napi_* functions.
target_link_libraries(js-toxcore-c--toxcore PRIVATE hermesvm
  "${TOXCORE_PREFIX}/lib/libtoxcore.a" "${TOXCORE_PREFIX}/lib/libsodium.a"
  "${TOXCORE_PREFIX}/lib/libopus.a" "${TOXCORE_PREFIX}/lib/libvpx.a" m)
