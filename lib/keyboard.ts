/** True while the user is typing in a field, where single-key shortcuts and Cmd/Ctrl+Z belong to the field. */
export const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
