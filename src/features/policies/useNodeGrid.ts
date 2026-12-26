import {useMemo, useState} from 'react';
import {useFilter} from 'react-aria-components';
import {LOCALE, useLang, useT} from '../../i18n';
import {readAliveOnly, saveAliveOnly} from './aliveOnly';
import {readNodeRegion, saveNodeRegion} from './nodeRegion';
import {nodeGridView, type MemberView} from './view';

export function useNodeGrid(nodes: MemberView[]) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [q, setQ] = useState('');
  const [region, setNodeRegion] = useState(readNodeRegion);
  const setRegion = (next: string) => {
    setNodeRegion(next);
    saveNodeRegion(next);
  };
  const [sort, setSort] = useState('latency');
  const [aliveOnly, setAlive] = useState(readAliveOnly);
  const setAliveOnly = (on: boolean) => {
    setAlive(on);
    saveAliveOnly(on);
  };
  const {contains} = useFilter({sensitivity: 'base'});
  const view = useMemo(() => nodeGridView(nodes, {q, region, sort, aliveOnly}, contains, t, locale), [nodes, q, region, sort, aliveOnly, contains, t, locale]);
  return {...view, q, setQ, setRegion, sort, setSort, aliveOnly, setAliveOnly};
}
