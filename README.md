# js-toxcore-c

Node.js bindings for [toxcore](https://github.com/TokTok/c-toxcore), written
in TypeScript.

```ts
import { Tox } from "js-toxcore-c";

using tox = new Tox();
console.log(Buffer.from(tox.address).toString("hex"));
```

The savedata encryption of toxcore is in `js-toxcore-c/toxencryptsave`:

```ts
import { passDecrypt, passEncrypt } from "js-toxcore-c/toxencryptsave";
```

Audio and video calls are in `js-toxcore-c/toxav`:

```ts
import { ToxAV } from "js-toxcore-c/toxav";

using av = new ToxAV(tox);
```

Device sync lives in `js-toxcore-c/sync`. It replicates account state across
devices without needing the native addon. `tools/update-sync-conformance`
copies the shared test cases.

```ts
import { PairingLink, Replica } from "js-toxcore-c/sync";
```

## Building

The bindings are a Node-API addon written in C++, with the API in TypeScript on
top. Most of both is generated from the toxcore headers with
[ApiGen](https://github.com/TokTok/hs-apigen). `npm install` builds the addon
with node-gyp, which finds toxcore with `pkg-config`. It needs GCC 13, clang 18
or newer. Node 24 runs the TypeScript sources as they are, so the tests need no
build step:

```sh
npm install
npm test
```

`npm run build` writes the JavaScript and the type declarations to `dist`.
