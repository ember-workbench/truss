// The FW-3 corpus: generic rules in the three syntaxes, with sample inputs. All names and
// numbers are fake. `null` marks a syntax that cannot write the rule. The test checks that
// each `null` is a construct that the printer of that language refuses.
import type { Inputs, Literal } from './ast.ts'

export interface Rule {
  name: string
  benchdog: object | null
  cel: string | null
  jdm: string | null
  samples: { inputs: Inputs; expect: Literal }[]
}

export const corpus: Rule[] = [
  {
    name: 'big-party',
    benchdog: { GreaterThanOrEqualTo: [{ Property: 'guests' }, 50] },
    cel: 'guests >= 50.0',
    jdm: 'guests >= 50',
    samples: [
      { inputs: { guests: 80 }, expect: true },
      { inputs: { guests: 50 }, expect: true },
      { inputs: { guests: 12 }, expect: false },
    ],
  },
  {
    name: 'gold-weekend',
    benchdog: {
      All: [{ Equal: [{ Property: 'tier' }, 'gold'] }, { Equal: [{ Property: 'weekend' }, true] }],
    },
    cel: 'tier == "gold" && weekend == true',
    jdm: 'tier == "gold" and weekend == true',
    samples: [
      { inputs: { tier: 'gold', weekend: true }, expect: true },
      { inputs: { tier: 'gold', weekend: false }, expect: false },
      { inputs: { tier: 'silver', weekend: true }, expect: false },
    ],
  },
  {
    name: 'needs-van',
    benchdog: {
      Any: [
        { GreaterThan: [{ Property: 'guests' }, 100] },
        { GreaterThan: [{ Property: 'distance' }, 25.5] },
        { Equal: [{ Property: 'hot_food' }, true] },
      ],
    },
    cel: 'guests > 100.0 || distance > 25.5 || hot_food == true',
    jdm: 'guests > 100 or distance > 25.5 or hot_food == true',
    samples: [
      { inputs: { guests: 120, distance: 3, hot_food: false }, expect: true },
      { inputs: { guests: 20, distance: 30, hot_food: false }, expect: true },
      { inputs: { guests: 20, distance: 3, hot_food: true }, expect: true },
      { inputs: { guests: 20, distance: 3, hot_food: false }, expect: false },
    ],
  },
  {
    name: 'not-closed',
    benchdog: { NotEqual: [{ Property: 'status' }, 'closed'] },
    cel: 'status != "closed"',
    jdm: 'status != "closed"',
    samples: [
      { inputs: { status: 'open' }, expect: true },
      { inputs: { status: 'closed' }, expect: false },
    ],
  },
  {
    name: 'nested-groups',
    benchdog: {
      All: [
        { LessThan: [{ Property: 'budget' }, 5000] },
        {
          Any: [
            { Equal: [{ Property: 'menu' }, 'buffet'] },
            { Equal: [{ Property: 'menu' }, 'canapes'] },
          ],
        },
      ],
    },
    cel: 'budget < 5000.0 && (menu == "buffet" || menu == "canapes")',
    jdm: 'budget < 5000 and (menu == "buffet" or menu == "canapes")',
    samples: [
      { inputs: { budget: 1200, menu: 'buffet' }, expect: true },
      { inputs: { budget: 1200, menu: 'plated' }, expect: false },
      { inputs: { budget: 9000, menu: 'canapes' }, expect: false },
    ],
  },
  {
    name: 'not-vegan',
    benchdog: null,
    cel: '!(diet == "vegan")',
    jdm: 'not (diet == "vegan")',
    samples: [
      { inputs: { diet: 'none' }, expect: true },
      { inputs: { diet: 'vegan' }, expect: false },
    ],
  },
  {
    name: 'menu-in-list',
    benchdog: null,
    cel: 'menu in ["buffet", "canapes", "bbq"]',
    jdm: 'menu in ["buffet", "canapes", "bbq"]',
    samples: [
      { inputs: { menu: 'bbq' }, expect: true },
      { inputs: { menu: 'plated' }, expect: false },
    ],
  },
  {
    name: 'staff-per-guest',
    benchdog: null,
    cel: 'guests / 12.0 + 1.0 <= staff',
    jdm: 'guests / 12 + 1 <= staff',
    samples: [
      { inputs: { guests: 60, staff: 6 }, expect: true },
      { inputs: { guests: 60, staff: 5 }, expect: false },
      { inputs: { guests: 66, staff: 6 }, expect: false },
    ],
  },
  {
    name: 'cost',
    benchdog: null,
    cel: 'guests * 18.5 + 250.0',
    jdm: 'guests * 18.5 + 250',
    samples: [
      { inputs: { guests: 10 }, expect: 435 },
      { inputs: { guests: 0 }, expect: 250 },
    ],
  },
  {
    name: 'room-by-size',
    benchdog: null,
    cel: 'guests > 40.0 ? "hall" : "salon"',
    jdm: 'guests > 40 ? "hall" : "salon"',
    samples: [
      { inputs: { guests: 41 }, expect: 'hall' },
      { inputs: { guests: 40 }, expect: 'salon' },
    ],
  },
  {
    name: 'negative-margin',
    benchdog: { LessThan: [{ Property: 'margin' }, -0.5] },
    cel: 'margin < -0.5',
    jdm: 'margin < -0.5',
    samples: [
      { inputs: { margin: -1 }, expect: true },
      { inputs: { margin: 0.25 }, expect: false },
    ],
  },
]
