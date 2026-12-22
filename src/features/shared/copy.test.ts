import {afterEach, expect, it, vi} from 'vitest';
import {toast} from '../../ui/ui';
import {copyLater, copyText} from './copy';
import {copyAndToast} from './copyAndToast';

vi.mock('../../ui/ui', () => ({toast: vi.fn()}));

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

it.each([
  [true, 'positive', 'ui.copied'],
  [false, 'negative', 'ui.copyFailed']
])('says whether the copy worked: %s', async (works, tone, key) => {
  const writeText = works ? vi.fn().mockResolvedValue(undefined) : vi.fn().mockRejectedValue(new Error('refused'));
  vi.stubGlobal('navigator', {clipboard: {writeText}});
  vi.stubGlobal('window', {isSecureContext: true});
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', {
    activeElement: null,
    body: {append: vi.fn()},
    createElement: () => ({style: {}, setAttribute: vi.fn(), select: vi.fn(), remove: vi.fn()}),
    execCommand: () => false
  });
  await copyAndToast('node-01', key => key, 'ui.copied');
  expect(toast).toHaveBeenLastCalledWith(tone, key);
});
