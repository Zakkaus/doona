type Named = ReadonlyArray<{id: string; name: string}>;
// The ids of the nodes and groups chosen by name. A name that matches none, or several, is returned in `unclear`.
export function memberIds(selected: {node: string[]; group: string[]}, nodes: Named, groups: Named): {ids: string[]; unclear: string[]} {
  const ids: string[] = [];
  const unclear: string[] = [];
  const add = (names: string[], from: Named) => {
    for (const name of names) {
      const matches = from.filter(item => item.name === name);
      if (matches.length === 1) ids.push(matches[0].id);
      else unclear.push(name);
    }
  };
  add(selected.node, nodes);
  add(selected.group, groups);
  return {ids, unclear};
}
