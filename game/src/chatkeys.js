export const editingInput = target => !!target?.matches?.('input, textarea, select, [contenteditable="true"]');
// Register before other capture listeners: they all honor gameUI. Native editing still works.
// The chat, and the full map's search boxes: a V or T typed there is a letter, not Vehicles or Settings.
export function protectChatKeys(e) { if (e.target?.matches?.('#mp-chat-input, .pp-search') || e.target?.closest?.('.fp')) e.gameUI = true; }
