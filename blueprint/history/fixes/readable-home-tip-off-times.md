# Fix: Readable Home tip off times

**Type:** Fix
**Status:** verified
**Branch:** fix/readable-home-tip-off-times

## The problem

Impeccable F13. Tip-off dates and times are 9.6px and faded on regular and featured Home cards.

## The fix

Use 12px or larger text with full opacity and strong theme-aware foreground while keeping the orange tint. Preserve final chips and narrow layouts.

## Build steps

- [x] Improve schedule chips and cover both themes. Done when ordinary and featured cards reach 4.5:1 or better without clipping at phone widths.

## Verify

Confirm local API health. Run home-layout.spec.js home-round-status.spec.js responsive.spec.js in Playwright, frontend lint and the root build.


<!-- blueprint:completion {"schemaVersion":1,"specBytes":708,"specSha256":"1c61e80bfb205198e873be969cf2eefb942bdb3d4d159146633c08ea6af5dfd0","branch":"refs/heads/fix/readable-home-tip-off-times","head":"16e524966434edc1adbff3acecb60301e90247fb","baseRef":"refs/heads/master","baseCommit":"16e524966434edc1adbff3acecb60301e90247fb","sourceTree":"a6412a5eb4afe623c4c7baea161cc8b06b851ad9","absentOptional":[]} -->
