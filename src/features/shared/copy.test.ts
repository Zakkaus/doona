import {afterEach, expect, it, vi} from 'vitest';
import {copyLater, copyText} from './copy';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('gives focus back after copying through a text area', async () => {
  class Element {
    isConnected = true;
    focus = vi.fn();
    closest() {
      return null;
    }
  }
  const button = new Element();
  const area = {value: '', style: {}, setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn()};
  vi.stubGlobal('HTMLElement', Element);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('window', {isSecureContext: false});
  vi.stubGlobal('document', {
    activeElement: button,
    body: {append: vi.fn()},
    createElement: () => area,
    execCommand: () => true
  });
  expect(await copyText('node-01')).toBe(true);
  expect(area.remove).toHaveBeenCalled();
  expect(button.focus).toHaveBeenCalledWith({preventScroll: true});
});

it('starts the clipboard write before the text is read, and fails with the error of the read', async () => {
  const write = vi.fn(async ([item]: Array<{data: Record<string, Promise<Blob>>}>) => void (await item.data['text/plain']));
  vi.stubGlobal('navigator', {clipboard: {write}});
  vi.stubGlobal('window', {isSecureContext: true});
  vi.stubGlobal(
    'ClipboardItem',
    class {
      constructor(public data: Record<string, Promise<Blob>>) {}
    }
  );
  let fail!: (error: Error) => void;
  const copied = copyLater(new Promise<string>((_, reject) => (fail = reject)));
  expect(write).toHaveBeenCalled();
  fail(new Error('refused'));
  await expect(copied).rejects.toThrow('refused');
});
