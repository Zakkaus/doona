import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {startTransition} from 'react';
import {useMessages} from '../i18n';
import {codeEditorChunk} from '../preload';

// Visual or text editing of a configuration section; pointing at the text mode loads its editor.
export function EditorModeSwitch({value, onChange, disabled}: {value: boolean; onChange: (text: boolean) => void; disabled: boolean}) {
  const t = useMessages();
  const preload = () => void codeEditorChunk.preload().catch(() => {});
  return (
    <SegmentedControl
      size="md"
      isDisabled={disabled}
      label={t.editorMode}
      value={value ? 'text' : 'visual'}
      onChange={next => startTransition(() => onChange(next === 'text'))}
    >
      <SegmentedControlItem value="visual" label={t.visualMode} />
      <SegmentedControlItem value="text" label={t.textMode} onPointerEnter={preload} onFocus={preload} />
    </SegmentedControl>
  );
}
