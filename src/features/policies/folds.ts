import {pinnedOwner} from '../../api/profiles';
import {readRecord, storageKeys} from '../../api/storage';
// Whether each group shows its members, kept per backend for the groups the reader set apart from their default: a
// manual group opens, an automatic one folds under its summary.
type Folds = Record<string, Record<string, boolean>>;
const readFolds = () => readRecord<Folds[string]>(storageKeys.policyFolds);
export function readFold(group: string, automatic: boolean): boolean {
  const saved = readFolds()[pinnedOwner()]?.[group];
  return typeof saved === 'boolean' ? saved : !automatic;
}
export function saveFold(group: string, automatic: boolean, expanded: boolean) {
  const folds = readFolds();
  const key = pinnedOwner();
  const own = {...folds[key]};
  if (expanded === !automatic) delete own[group];
  else own[group] = expanded;
  if (Object.keys(own).length) folds[key] = own;
  else delete folds[key];
  try {
    localStorage.setItem(storageKeys.policyFolds, JSON.stringify(folds));
  } catch {
    /* Retain this session's fold. */
  }
}
