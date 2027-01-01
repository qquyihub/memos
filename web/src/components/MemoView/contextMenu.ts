const NATIVE_CONTEXT_MENU_SELECTOR = "a, img, video, audio, button, input, textarea, select, [contenteditable='true'], [data-native-context-menu]";

export function shouldPreserveNativeMemoContextMenu(target: EventTarget | null, selectedText: string): boolean {
  if (selectedText.trim()) return true;
  if (!target || typeof (target as Element).closest !== "function") return false;
  return Boolean((target as Element).closest(NATIVE_CONTEXT_MENU_SELECTOR));
}
