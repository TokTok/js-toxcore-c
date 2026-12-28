{
  "targets": [
    {
      "target_name": "toxcore",
      "sources": [
        "native/addon.cc",
        "native/bind.cc",
        "native/call.cc",
        "native/keys.cc",
        "native/objects.cc",
        "native/tox.cc",
        "native/toxav.cc",
        "native/toxencryptsave.cc",
        "native/types.cc"
      ],
      "defines": ["NAPI_VERSION=8"],
      "cflags_cc!": ["-fno-exceptions"],
      "cflags_cc": ["-std=c++20", "-Wall", "-Wextra", "-Werror", "<!@(pkg-config --cflags toxcore)"],
      "xcode_settings": {
        "CLANG_CXX_LANGUAGE_STANDARD": "c++20",
        "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
        "OTHER_CPLUSPLUSFLAGS": ["<!@(pkg-config --cflags toxcore)"]
      },
      "ldflags": ["-Wl,-rpath,<!(pkg-config --variable=libdir toxcore)"],
      "libraries": ["<!@(pkg-config --libs toxcore)"]
    }
  ]
}
