# Vendored export dependencies

- [Mediabunny 1.66.5](https://www.npmjs.com/package/mediabunny/v/1.66.5), MPL-2.0. The npm package includes the source for this bundle. The browser bundle exports `BufferTarget`, `CanvasSource`, `Mp4OutputFormat`, `Output`, `WebMOutputFormat`, and `canEncodeVideo` from `dist/modules/src/index.js`.
- [fflate 0.8.4](https://www.npmjs.com/package/fflate/v/0.8.4), MIT. The browser bundle exports `Zip` and `ZipPassThrough` from `esm/browser.js`.
- [gif.js 0.2.0](https://github.com/jnordberg/gif.js/tree/v0.2.0), MIT. The original `gif.worker.js` encodes individual GIF frames.

The two ES modules were bundled from the listed entry points with esbuild 0.27.2 using `--bundle --format=esm --minify --legal-comments=inline`. They load on demand from the same origin as the app.
