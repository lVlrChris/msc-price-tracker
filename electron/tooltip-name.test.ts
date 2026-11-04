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

  // In storage the cursor hides the first letter, and here that's the letter that decides: "wo"
  // is 1 edit from Two-handed and 2 from One-Handed. Too close to call, so no answer.
  it('gives no answer when only a hidden letter could decide', () => {
    const title = 'pW wo-handed Sword Attack Scroll: Intermediate _ [IF AW oF oF 9 dll';
    expect(nameInTitle(title, SCROLLS)).toBeNull();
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
});
