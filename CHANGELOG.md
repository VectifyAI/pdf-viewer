# Changelog

## [0.7.2](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.7.1...pdf-viewer-v0.7.2) (2026-12-22)


### Bug Fixes

* **highlight:** start the highlight inside the page's border ([e5d09d3](https://github.com/VectifyAI/pdf-viewer/commit/e5d09d3f943591b2786fd47cbdcbeaf6a8670214))
* **highlight:** start the highlight inside the page's border ([ece6f25](https://github.com/VectifyAI/pdf-viewer/commit/ece6f25f670c4083a504906e7e0d1b25e5749cc3))

## [0.7.1](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.7.0...pdf-viewer-v0.7.1) (2026-12-22)


### Bug Fixes

* **viewer:** take the pages out when the viewer unmounts ([957c9a6](https://github.com/VectifyAI/pdf-viewer/commit/957c9a6be236ccfa04ffc4c4ac8fa3fc8d2f324a))
* **viewer:** take the pages out when the viewer unmounts ([d5bb687](https://github.com/VectifyAI/pdf-viewer/commit/d5bb687e96882dc57f5452752af9346fb57ce41b))

## [0.7.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.6.0...pdf-viewer-v0.7.0) (2026-11-10)


### Features

* **viewer:** scrollToRegion zooms to a region too small to see with fit ([02bbd76](https://github.com/VectifyAI/pdf-viewer/commit/02bbd76ebf9aac71e627d397f1b0e02c5d0cae2c))
* **viewer:** scrollToRegion zooms to a region too small to see with fit ([a1b1a9e](https://github.com/VectifyAI/pdf-viewer/commit/a1b1a9ee0bcc28b7c803c816983d6ebe2de640ac))

## [0.6.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.5.1...pdf-viewer-v0.6.0) (2026-11-03)


### Features

* **viewer:** scrollToRegion takes a bbox in the displayed frame ([bcf5021](https://github.com/VectifyAI/pdf-viewer/commit/bcf5021c606587d96fb65d11a47f28a892ae1f11))
* **viewer:** scrollToRegion takes a bbox in the displayed frame with frame: "displayed" ([515521e](https://github.com/VectifyAI/pdf-viewer/commit/515521ebcf3529106a2b32e570009b49ed0c26c7))

## [0.5.1](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.5.0...pdf-viewer-v0.5.1) (2026-08-26)


### Bug Fixes

* **viewer:** throttle onProgress store notifications ([02a52ae](https://github.com/VectifyAI/pdf-viewer/commit/02a52aed1dc5a87059a4a2c4b7c8b07a053d882b))
* **viewer:** throttle onProgress store notifications ([9f7813d](https://github.com/VectifyAI/pdf-viewer/commit/9f7813d9220f682fe24d73369cc535fd7ee5bdd1))

## [0.5.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.4.2...pdf-viewer-v0.5.0) (2026-07-06)


### Features

* **types:** expose wasmUrl/iccUrl on PdfDocumentOptions ([e1aee66](https://github.com/VectifyAI/pdf-viewer/commit/e1aee66e44fdeeb052bd02d46bb1691f6ab86fe8))
* **types:** expose wasmUrl/iccUrl on PdfDocumentOptions ([a41ff9d](https://github.com/VectifyAI/pdf-viewer/commit/a41ff9d1af060d268595bf5af5fe559a17ff385a))

## [0.4.2](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.4.1...pdf-viewer-v0.4.2) (2026-06-16)


### Bug Fixes

* re-export pdfjs-dist legacy build for browser compatibility ([c4091b1](https://github.com/VectifyAI/pdf-viewer/commit/c4091b161feb08b7a4a103a3642f6761dbf37a61))

## [0.4.1](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.4.0...pdf-viewer-v0.4.1) (2026-06-11)


### Bug Fixes

* disable annotation editor to stop document-level drag listener crash ([9644f7c](https://github.com/VectifyAI/pdf-viewer/commit/9644f7c28434da3a6a302ffd19c1c6ab3ac030ac))

## [0.4.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.3.1...pdf-viewer-v0.4.0) (2026-05-28)


### Features

* **viewer:** grouped document/viewer options + layout/progress hooks ([895ca0f](https://github.com/VectifyAI/pdf-viewer/commit/895ca0fd40613c15a585be9dedee57cf5682123a))


### Bug Fixes

* **errors:** classify PasswordException + sync README hooks/handle docs ([917ee76](https://github.com/VectifyAI/pdf-viewer/commit/917ee76159fa29e716f4c4bdf34e7aabc00d8d34))
* **viewer:** plug pdf.js abortSignal + multiple lifecycle/race holes ([3022661](https://github.com/VectifyAI/pdf-viewer/commit/30226618ed1c337cf854316023cd8a1f7329c72c))
* **viewer:** React 18 ref compat, scrollToRegion race guard, isLoading reset ([38545fc](https://github.com/VectifyAI/pdf-viewer/commit/38545fca953ac4666a99e2429c29fa3f1b3280ca))

## [0.3.1](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.3.0...pdf-viewer-v0.3.1) (2026-05-27)


### Bug Fixes

* **viewer:** defer mouse-pan preventDefault until drag activation ([df9ed5c](https://github.com/VectifyAI/pdf-viewer/commit/df9ed5ce18ebd9ed2dfc9bf2ce966822d1d08a9b))

## [0.3.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.2.0...pdf-viewer-v0.3.0) (2026-05-26)


### Features

* **viewer:** add defaultZoomMode prop and setZoomMode on the handle ([3b7ef7e](https://github.com/VectifyAI/pdf-viewer/commit/3b7ef7e2956a630156bd8c798af6145f5517049b))

## [0.2.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.1.0...pdf-viewer-v0.2.0) (2026-05-26)


### ⚠ BREAKING CHANGES

* the package no longer ships a CSS file. `dist/style.css` is gone, `import "@pageindex/pdf-viewer"` no longer side-effect imports any CSS, and `package.json` is now `sideEffects: false`.
* removes `Toolbar`, `PageIndicator`, `ZoomControls`, `RotationControl`, and `PdfSkeleton` exports along with the `PdfViewer.*` static attachments. The package now only ships PDF rendering plus state subscription and imperative control; consumers own all visible UI.

### Features

* add block-level highlight and coordinate system ([c0601eb](https://github.com/VectifyAI/pdf-viewer/commit/c0601eb51dcc1172c410133a3862c9a8b1a04c86))
* add controlled, uncontrolled, and imperative page modes ([ef0e4cb](https://github.com/VectifyAI/pdf-viewer/commit/ef0e4cb484b8506d459499ed43fc7f8bac477b49))
* add error classification, version check, and loading skeleton ([7fd19f2](https://github.com/VectifyAI/pdf-viewer/commit/7fd19f24614bfaebecd3caf67e16517062f04aec))
* add highlight fade, topOffset, and container resize reflow ([d1079b2](https://github.com/VectifyAI/pdf-viewer/commit/d1079b2b2dd59be21894258f7e032755f0a4097e))
* add PdfViewer component for static PDF rendering ([0cf0561](https://github.com/VectifyAI/pdf-viewer/commit/0cf05612d9493375e4859a0efa37f468bc5cf74b))
* add toolbar and sub-components ([6ec98ef](https://github.com/VectifyAI/pdf-viewer/commit/6ec98ef22287c73cf36fc4970b4c038f9dc596b4))
* click-and-drag pan when scale &gt; 1 ([0fd795b](https://github.com/VectifyAI/pdf-viewer/commit/0fd795bb3ccb0a65164a66d541cfbfba70fda7d1))
* pinch zoom on touchscreen and trackpad ([9b98afc](https://github.com/VectifyAI/pdf-viewer/commit/9b98afc8d89b18e6e2f7aee1294ab2d6f9dc5b93))
* **viewer:** zoomMode API and resize-aware numeric scale ([3d8eb47](https://github.com/VectifyAI/pdf-viewer/commit/3d8eb473d62f27c71f880879043eee5b3b5fc6ac))


### Bug Fixes

* defer currentPageNumber writes until pdf.js pagesinit fires ([b656abe](https://github.com/VectifyAI/pdf-viewer/commit/b656abeda8b8bf7047ebc228450a610e3449a368))


### Code Refactoring

* convert to headless — remove built-in chrome, add selector store ([e0dbbe4](https://github.com/VectifyAI/pdf-viewer/commit/e0dbbe4367c6891a0c56ef6b6bcb76a7b17efd5c))
* drop bundled CSS, inline all required styles ([16af76f](https://github.com/VectifyAI/pdf-viewer/commit/16af76f356ed6cf35196d8efeda49ba684ba0d36))
