/**
 * The part of an element a locator points at. A capability declares which roles its elements
 * need, and each role is one key in the locator registry
 * (`<Section>.<ELEMENT>.<ROLE>=<locator>` in locators.properties). Single-part elements have one
 * role; composite ones (a custom dropdown: the button that opens it and the options it shows)
 * have several, each located independently.
 */
export const ElementRole = {
  /** Something you click: a button, link, menu toggle. */
  TRIGGER: 'TRIGGER',
  /** Something you type into, tick or pick from: input, textarea, checkbox, native select. */
  INPUT: 'INPUT',
  /** Something you read: a label, banner, heading, cell. */
  TEXT: 'TEXT',
  /** A repeated set of items read together: list rows, card titles. */
  LIST: 'LIST',
  /** The options a composite control shows once opened (matched by their text). */
  OPTION: 'OPTION',
} as const;

export type ElementRole = (typeof ElementRole)[keyof typeof ElementRole];
