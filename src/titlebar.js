// The titlebar's Scratch Chat pills: the one visibility rule, kept pure so it needs no host.

"use strict";

// Whether the titlebar pills are shown. They are on unless the setting says otherwise, and the
// read fails open: a missing or malformed settings object (an old store, a cleared one, an
// array) keeps them visible rather than hiding the plugin's entry points.
function titlebarVisible(settings) {
    if (settings === null || typeof settings !== "object" || Array.isArray(settings)) {
        return true;
    }
    return settings.showTitlebarActions !== false;
}

module.exports = { titlebarVisible };
