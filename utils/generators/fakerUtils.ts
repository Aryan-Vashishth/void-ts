import { faker } from '@faker-js/faker';

/**
 * Test data generators. Every name, email, phone and free-text value a test creates comes from
 * here, so created records look like real data and never carry markers such as "Test" or
 * "QA-123" that an app might treat specially. Extend this file rather than inlining faker calls.
 *
 * QA_EMAIL_DOMAIN (env, optional): the domain for generated addresses. Point it at an inbox you
 * control (a Mailsac custom domain, a catch-all) when tests must receive the mail; otherwise the
 * default reserved domain guarantees nothing is ever delivered to a real person.
 */

const EMAIL_DOMAIN = () => process.env.QA_EMAIL_DOMAIN?.trim() || 'example.com';

export function firstName(): string {
  return faker.person.firstName().replace(/'/g, '');
}

export function lastName(): string {
  return faker.person.lastName().replace(/'/g, '');
}

export function fullName(): string {
  return `${firstName()} ${lastName()}`;
}

export function email(): string {
  const localPart = faker.internet.email().split('@')[0].toLowerCase();
  return `${localPart}.${faker.string.alphanumeric(5).toLowerCase()}@${EMAIL_DOMAIN()}`;
}

export function phone(): string {
  return faker.phone.number({ style: 'national' }).replace(/[^\d]/g, '');
}

export function company(): string {
  return faker.company.name().replace(/'/g, '');
}

export function jobTitle(): string {
  return faker.person.jobTitle();
}

export function street(): string {
  return faker.location.streetAddress();
}

export function city(): string {
  return faker.location.city();
}

export function state(): string {
  return faker.location.state({ abbreviated: true });
}

export function zipCode(): string {
  return faker.location.zipCode();
}

export function country(): string {
  return faker.location.country();
}

export function website(): string {
  return faker.internet.url();
}

/** A password that satisfies common complexity rules (upper, lower, digit, symbol, 14 chars). */
export function password(): string {
  return `${faker.string.alpha({ length: 4, casing: 'upper' })}${faker.string.alpha({ length: 5, casing: 'lower' })}${faker.string.numeric(4)}!`;
}

export function price(min: number, max: number): string {
  return faker.number.float({ min, max, fractionDigits: 2 }).toFixed(2);
}

export function number(digits: number): string {
  return faker.string.numeric(digits);
}

export function uniqueId(): string {
  return crypto.randomUUID();
}

/** Free text of at most `maxChars` characters, ending in "..." when cut. */
export function description(maxChars: number): string {
  let text = '';
  while (text.length < maxChars) text += `${faker.lorem.sentence(5)} `;
  text = text.trim();
  if (text.length <= maxChars) return text;
  return maxChars > 3 ? `${text.substring(0, maxChars - 3)}...` : text.substring(0, maxChars);
}

export function futureDate(days: number): Date {
  return faker.date.soon({ days });
}

export function pastDate(days: number): Date {
  return faker.date.recent({ days });
}
