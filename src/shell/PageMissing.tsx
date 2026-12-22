import type {ReactNode} from 'react';
import type {Capabilities, Version} from '../api/model';
import {useLang, useT, type Lang, type Translator} from '../i18n';
import {useCapabilities, useVersion} from '../store';
import {MissingLine} from '../features/shared/MissingData';
import {isLimited, missingData, type Missing} from '../features/shared/missing';
import {features} from './registry';

// Why a page the backend does not offer is missing, from the resources it needs: a cause that can be lifted comes before
// one this build cannot change.
function pageMissing(
  path: string,
  capabilities: Capabilities | undefined,
  version: Pick<Version, 'engine'> | undefined,
  t: Translator,
  lang: Lang
): Missing | undefined {
  const feature = features.find(feature => feature.path === path);
  if (!capabilities || !feature?.nav) return undefined;
  const label = t(feature.nav.titleKey);
  const needed: readonly string[] = feature.requires.resources ?? [];
  const found = needed.filter(isLimited).flatMap(id => {
    const missing = missingData(id, {capabilities, version}, t, lang);
    return missing ? [missing.help ? missing : missingData(id, {capabilities, version, label}, t, lang)!] : [];
  });
  return found.find(missing => missing.help) ?? found[0];
}

export function PageMissing({path, children}: {path: string; children: ReactNode}) {
  const missing = pageMissing(path, useCapabilities().data, useVersion().data, useT(), useLang());
  return missing ? <MissingLine missing={missing} /> : children;
}
