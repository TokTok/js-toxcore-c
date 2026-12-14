# The tools android/build.sh needs, on NixOS. `--arg c-toxcore PATH` takes a local checkout.
{
  c-toxcore ? builtins.fetchGit {
    url = "https://github.com/TokTok/c-toxcore";
    rev = "844cd6156236b66ee65f0a3ecea46502b1d31474";
    submodules = true;
  },
}:
let
  android = import ((c-toxcore.outPath or c-toxcore) + "/other/android") { };
  inherit (android) pkgs;
in
# The versions NitroUI builds with.
android.shell {
  platformVersions = [ "36" ];
  buildToolsVersions = [ "35.0.0" "36.0.0" ];
  cmakeVersions = [ "3.22.1" ];
  packages = with pkgs; [
    gradle bun nodejs zip
  ];
}
