import type {Capabilities, ConfigSection, ConfigSource} from '../api/model';
import {scanConfig} from './text';

// The sources as the rule and DNS server screens work on them. The backend refuses the whole text of a source with a
// listener secret in it, but may still replace its `routing` or `dns` section alone; such a source comes back writable
// and marked, and every other one as it is.
export function sectionSources(sources: ConfigSource[], capabilities: Capabilities | undefined): ConfigSource[] {
  if (!capabilities?.resources.config['x-honk']?.section_edit) return sources;
  return sources.map(source =>
    !source.writable && (source.read_only_reason === 'listener_secret_source' || source.read_only_reason === 'listener_secret_in_content')
      ? {...source, writable: true, read_only_reason: undefined, sectionsOnly: true}
      : source
  );
}

// The one top-level section an edit changed, whole, or null when it changed anything else. A section the text did not
// have counts only at its end, where the backend appends it.
export function changedSection(before: string, after: string): {section: ConfigSection; content: string} | null {
  const [old, now] = [before, after].map(text => scanConfig(text).blocks);
  for (const section of ['routing', 'dns'] as const) {
    const [was, ...repeated] = old.filter(block => block.name === section);
    const [block, ...others] = now.filter(block => block.name === section);
    if (!block || repeated.length || others.length) continue;
    const [head, tail] = [after.slice(0, block.from), after.slice(block.to)];
    const alone = was ? head === before.slice(0, was.from) && tail === before.slice(was.to) : head.trimEnd() === before.trimEnd() && !tail.trim();
    if (alone) return {section, content: after.slice(block.from, block.to)};
  }
  return null;
}
