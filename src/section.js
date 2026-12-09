"use strict";

// Where the plugin's sidebar rows register. No host APIs: the placement is a value other modules
// and tests read, and `slotAt` is the one translation from it to the host's slot name.

// A (the current choice): `sidebar.section`, under the native actions.
// B: change this constant to "footer" and the one AddSlot in src/ui.js follows through slotAt();
// nothing else changes. The host's contract (1.16) publishes no `sidebar.footer` slot yet, so B
// only becomes possible once the host offers one - the decision stays this line.
const PLACEMENT = "section";

function slotAt(placement) {
  return "sidebar." + (placement === "footer" ? "footer" : "section");
}

module.exports = {
  PLACEMENT: PLACEMENT,
  slotAt: slotAt,
};