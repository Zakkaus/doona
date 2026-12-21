// Puts text on the clipboard. The Clipboard API needs a secure context, which a router's plain-HTTP address is not, so
// a selected text area and the copy command stand in there. Resolves to whether the text was copied.
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refused, for example without focus: the copy command may still work.
  }
  // Selecting the text area moves focus to it; focus goes back once it is removed, so the keyboard stays where it was.
  const active = document.activeElement;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  // A native modal makes the rest of the document inert, so its copy field must stay inside that dialog.
  const container = active instanceof HTMLElement ? (active.closest('dialog[open]') ?? document.body) : document.body;
  container.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    if (active instanceof HTMLElement && active.isConnected) active.focus({preventScroll: true});
  }
}
// Copies text that is still being read. Safari only lets a page write the clipboard during the press itself, so the write
// starts at once and the clipboard waits for the text. Rejects with the read's own error.
export async function copyLater(text: Promise<string>): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({'text/plain': text.then(value => new Blob([value], {type: 'text/plain'}))})]);
      return true;
    } catch {
      // The write was refused or the read failed: what follows throws the read's error or copies the text another way.
    }
  }
  return copyText(await text);
}
