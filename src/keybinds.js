// The plugin's keybinds, one entry per command id, in the one place both halves read them.
//
// Rune's chords, unchanged: `mod` is Cmd on macOS and Ctrl elsewhere, and the extra `shift`
// keeps each chord out of the AltGr space (Ctrl+Alt), which Windows swallows before the letter
// arrives. Settings is a palette-only entry: null means no chord of its own.

"use strict";

const KEYBINDS = Object.freeze({
    new: "mod+alt+shift+n",
    project: "mod+alt+shift+m",
    convert: "mod+shift+c",
    settings: null,
});

module.exports = { KEYBINDS };
