import { describe, expect, it } from 'vitest';
import { editsToFind, nameInTitle } from './tooltip-name.js';

// Items sharing one icon, like the 52 Intermediate scrolls.
const SCROLLS = [
  'Earring LUK Scroll: Intermediate',
  'Earring STR Scroll: Intermediate',
  'Overall Armor LUK Scroll: Intermediate',
  'Hat Accuracy Scroll: Intermediate',
  'Two-handed Sword Attack Scroll: Intermediate',
  'One-Handed Sword Attack Scroll: Intermediate',
];
const LESSER = [
  'Cape Weapon Def. Scroll: Lesser',
  'Cape Magic Def. Scroll: Lesser',
  'Topwear DEF Scroll: Lesser',
];

describe('editsToFind', () => {
  it('is 0 for the name itself, and for the name inside noise', () => {
    expect(editsToFind('return scroll', 'return scroll')).toBe(0);
    expect(editsToFind('return scroll', 'xx return scroll yy')).toBe(0);
  });

  it('counts a missing first letter and a wrong letter', () => {
    expect(editsToFind('earring', 'arring')).toBe(1);
    expect(editsToFind('earring', 'earrjng')).toBe(1);
  });

  it('counts an edit for starting inside a word', () => {
    expect(editsToFind('opal ore', 'topaz ore')).toBe(2); // "opaz ore", from inside Topaz
    expect(editsToFind('ore', 'topaz ore')).toBe(0);
  });
});

describe('nameInTitle', () => {
  // What OCR really made of the titles in the stream frames.
  it.each([
    ['A":arring LUK Scroll: Intermediate', SCROLLS, 'Earring LUK Scroll: Intermediate'],
    ['WP: ape Weapon Def. Scroll: Lesser', LESSER, 'Cape Weapon Def. Scroll: Lesser'],
  ])('finds the name in %s', (title, names, expected) => {
    expect(nameInTitle(title, names)).toBe(expected);
  });

  // Written by hand: no frame has this scroll's tooltip in the inventory, where titles read whole.
  it('finds a whole title with noise before it', () => {
    const title = 'xx Two-handed Sword Attack Scroll: Intermediate';
    expect(nameInTitle(title, SCROLLS)).toBe('Two-handed Sword Attack Scroll: Intermediate');
  });

  // In storage the cursor hides the first letter: "wo-handed" is Two-handed without its T. It used
  // to be no answer, because One-Handed could borrow the o from inside "wo" for free; starting
  // inside a word now costs an edit (1 against 3). A hidden O would leave "ne-Handed" instead.
  it('names a title whose hidden first letter leaves the rest of the word', () => {
    const title = 'pW wo-handed Sword Attack Scroll: Intermediate _ [IF AW oF oF 9 dll';
    expect(nameInTitle(title, SCROLLS)).toBe('Two-handed Sword Attack Scroll: Intermediate');
  });

  it('gives no answer when the part that differs is hidden', () => {
    // Only the end of the name was read: this fits Earring LUK and Overall Armor LUK alike.
    expect(nameInTitle('UK Scroll: Intermediate', SCROLLS)).toBeNull();
  });

  it('gives no answer for a title that fits none of the names', () => {
    expect(nameInTitle('md UIT IW WWII R WY 3', SCROLLS)).toBeNull();
    expect(nameInTitle('', SCROLLS)).toBeNull();
  });

  it('counts the same name twice as one name', () => {
    expect(nameInTitle('Candy Heart', ['Candy Heart', 'Candy Heart'])).toBe('Candy Heart');
  });

  // Your Etc tab, 2026-11-28 (session 1065): the ores, and a refined jewel's name inside one.
  const ORES = [
    'Topaz',
    'Topaz Ore',
    'Opal Ore',
    'Emerald Ore',
    'Sapphire Ore',
    'Gold Ore',
    'Garnet Ore',
    'Amethyst Ore',
  ];

  // Read like this by OCR while hovering Topaz Ore: the cursor's noise in front, O read as Q.
  it.each(['5 | Topaz Qre', 'Nk Topaz Qre', 'Topaz Ore'])(
    'takes the longer name its extra letters fit, in %s',
    (title) => {
      expect(nameInTitle(title, ORES)).toBe('Topaz Ore');
    },
  );

  it('keeps the shorter name when the title has no more of the longer one', () => {
    expect(nameInTitle('Topaz', ORES)).toBe('Topaz');
  });

  it("doesn't take a longer name that needs a whole word more", () => {
    const names = ['Scroll for Gloves for ATT', 'Dark Scroll for Gloves for ATT'];
    expect(nameInTitle('Scroll for Gloves for ATT', names)).toBe('Scroll for Gloves for ATT');
  });

  it('gives no answer when two longer names fit alike', () => {
    expect(nameInTitle('Topaz', ['Topaz Ore', 'Topaz Ring'])).toBeNull();
  });

  // Names one letter apart, all on the same icon: 9 of the 52 scrolls per strength.
  const CLOSE = [
    'Hat HP Scroll: Intermediate',
    'Hat MP Scroll: Intermediate',
    'Bow Attack Scroll: Intermediate',
    'Crossbow Attack Scroll: Intermediate',
  ];

  it.each(CLOSE)('tells %s from the name next to it when read exactly', (name) => {
    expect(nameInTitle(`o ${name}`, CLOSE)).toBe(name);
  });

  it('gives no answer between close names when a letter is misread', () => {
    expect(nameInTitle('Hat NP Scroll: Intermediate', CLOSE)).toBeNull();
  });
});
