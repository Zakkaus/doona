import {serializeConditions} from './conditions';
import {deviceKind, leadingScope, type DeviceScope, type ScopeKey} from './deviceScope';
import {ruleLine} from './ruleText';
import {applyEdits, type Edit} from './text';

// `line` is the first rule's, for a caller to check against the listed rules.
export function readDeviceScope(text: string): (DeviceScope & {line: number}) | null {
  const found = leadingScope(text);
  if (!found) return null;
  const {lines, first} = found;
  const mode = !lines.length ? 'all' : lines[0].key === 'only' ? 'only' : 'except';
  return {mode, devices: [...new Set(lines.flatMap(line => line.devices))], line: first};
}

const sameDevices = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
export const sameScope = (a: DeviceScope, b: DeviceScope) => a.mode === b.mode && (a.mode === 'all' || sameDevices(a.devices, b.devices));

// Replaces the scope in one edit of the text. A rule that stays keeps its line and only takes the new devices.
export function writeDeviceScope(text: string, {mode, devices}: DeviceScope): string | null {
  const found = leadingScope(text);
  if (!found) return null;
  const wanted = new Map<ScopeKey, string[]>();
  if (mode !== 'all')
    for (const device of [...new Set(devices)]) {
      const key = mode === 'only' ? 'only' : deviceKind(device);
      wanted.set(key, [...(wanted.get(key) ?? []), device]);
    }
  const conditionOf = (list: string[]) =>
    serializeConditions(
      (['mac', 'sip'] as const).flatMap(kind => {
        const value = list.filter(device => deviceKind(device) === kind).join(', ');
        return value ? [{kind, value, negate: mode === 'only'}] : [];
      })
    )!;
  const edits: Edit[] = [];
  for (const line of found.lines) {
    const next = wanted.get(line.key);
    wanted.delete(line.key);
    if (!next) edits.push({from: line.from, to: line.to, text: ''});
    else if (!sameDevices(line.devices, next)) edits.push({...line.condition, text: conditionOf(next)});
  }
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const added = (['only', 'mac', 'sip'] as const).flatMap(key => {
    const list = wanted.get(key);
    return list ? [found.indent + ruleLine(conditionOf(list), 'direct', true) + newline] : [];
  });
  // The first scope goes above the comment lines that head the first rule.
  let {at} = found;
  while (!found.lines.length && at > 0) {
    const above = text.lastIndexOf('\n', at - 2) + 1;
    if (!text.slice(above, at).trimStart().startsWith('#')) break;
    at = above;
  }
  if (added.length) edits.push({from: at, to: at, text: added.join('')});
  return applyEdits(text, edits);
}
