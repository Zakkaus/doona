import {describe, expect, it} from 'vitest';
import {rowFill, tileLayouts} from './packing';

describe('rowFill', () => {
  const cell = (top: number, span: number) => ({top, span});
  it.each([
    ['a full row keeps its spans', [cell(0, 3), cell(0, 3), cell(0, 6)], [0, 0, 0]],
    ['the last card of a short row takes the free tracks', [cell(0, 4), cell(0, 4), cell(0, 4), cell(120, 4)], [0, 0, 0, 8]],
    ['rows are told apart by their tops', [cell(0, 6), cell(0.4, 3), cell(300, 6), cell(300, 6)], [0, 3, 0, 0]],
    ['an empty section has nothing to fill', [], []]
  ])('%s', (_, cells, expected) => {
    expect(rowFill(cells, 12)).toEqual(expected);
  });
});

describe('tileLayouts', () => {
  it.each([
    [
      'tiles in a row stack together when one stacks, narrow or tall',
      [
        {top: 0, stacks: false},
        {top: 0, stacks: true},
        {top: 0, stacks: false}
      ],
      ['stacked', 'stacked', 'stacked']
    ],
    [
      'another row keeps its own layout',
      [
        {top: 0, stacks: true},
        {top: 122, stacks: false},
        {top: 122.4, stacks: false}
      ],
      ['stacked', 'inline', 'inline']
    ],
    [
      'a row of wide tiles stays inline',
      [
        {top: 0, stacks: false},
        {top: 0, stacks: false}
      ],
      ['inline', 'inline']
    ],
    [
      'a tall tile stacks alone among standard ones, and a short tile never stacks',
      [
        {top: 0, stacks: true, band: 'tall'},
        {top: 0, stacks: false, band: 'standard'},
        {top: 0, stacks: true, band: 'short'},
        {top: 0, stacks: false, band: 'short'}
      ],
      ['stacked', 'inline', 'inline', 'inline']
    ]
  ])('%s', (_, tiles, expected) => {
    expect(tileLayouts(tiles)).toEqual(expected);
  });
});
