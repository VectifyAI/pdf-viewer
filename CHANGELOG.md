# Changelog

## [0.3.0](https://github.com/VectifyAI/pdf-viewer/compare/pdf-viewer-v0.2.0...pdf-viewer-v0.3.0) (2026-05-26)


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
