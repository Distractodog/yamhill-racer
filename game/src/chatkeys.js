export const editingInput = target => !!target?.matches?.('input, textarea, select, [contenteditable="true"]');
// Register before other capture listeners: they all honor gameUI. Native editing still works.
export function protectChatKeys(e) { if (e.target?.id === 'mp-chat-input') e.gameUI = true; }
