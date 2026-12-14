{
  "targets": [
    {
      "target_name": "toxcore",
      "sources": [
        "native/addon.c",
        "native/conference.c",
        "native/encryptsave.c",
        "native/events.c",
        "native/file.c",
        "native/friend.c",
        "native/group.c",
        "native/tox.c",
        "native/toxav.c"
      ],
      "defines": ["NAPI_VERSION=8"],
      "cflags": ["-std=c11", "-Wall", "-Wextra", "-Werror", "<!@(pkg-config --cflags toxcore)"],
      "ldflags": ["-Wl,-rpath,<!(pkg-config --variable=libdir toxcore)"],
      "libraries": ["<!@(pkg-config --libs toxcore)"]
    }
  ]
}
