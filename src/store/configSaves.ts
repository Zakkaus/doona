import type {Api} from '../api/api';
import type {EngineConfig} from '../api/engines';
import type {ConfigRevisionList} from '../api/model';

// A save is a named revision. Every write and switch records a new unnamed one, so the name of the save it came from has
// to follow it. Returns the revision whose name belongs to the active one: the nearest named ancestor of an unnamed head,
// or one a move cut short left with the head's own name. A plain backup that was switched to and an import belong to no save.
// An unnamed copy of a save is left alone, since another tab may be about to name it; `leaving` moves the name even so.
export function saveMove({active, revisions}: Pick<ConfigRevisionList, 'active' | 'revisions'>, leaving = false): {from: number; name: string} | null {
  const at = (revision: number | null | undefined) => revisions.find(row => row.revision === revision);
  const head = at(active);
  let row = head;
  while (head && row && row.origin !== 'import') {
    const activated = row.origin === 'activate';
    const source = at(activated ? row.restored_from : row.parent);
    if (source?.name) {
      const copy = head.origin !== 'activate' && head.content_sha256 === source.content_sha256;
      return (head.name ? head.name === source.name : leaving || !copy) ? {from: source.revision, name: source.name} : null;
    }
    if (activated) return null;
    row = source;
  }
  return null;
}

// Moves the name, and says whether there was one to move. The new revision is named first, so a failure in between
// leaves two that share the name, which the next call settles, and never none.
export async function followSave(api: Api, config: EngineConfig, list: ConfigRevisionList, leaving = false, signal?: AbortSignal): Promise<boolean> {
  const move = saveMove(list, leaving);
  if (!move) return false;
  await api.renameConfigRevision(config, list.active!, move.name, signal);
  await api.renameConfigRevision(config, move.from, null, signal);
  return true;
}
