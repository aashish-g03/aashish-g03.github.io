import type { Fields, FieldErrors } from '@/lib/contact';

/** The reasons' wording (`site.contactUnit.invalid`), or blanks where only which fields fail matters. */
type Why = Record<'name' | 'emailBad' | 'emailEmpty' | 'message', string>;

/**
 * The FORM's validation (§7.6.6), in a leaf of its own: the engine's composer stub checks a SEND before it shows
 * "› sending" (checkpoint 6 review), and the controls chunk takes this same function through its context, so no
 * module is shared between the engine and that chunk (a shared one would split into a chunk the engine loads up front).
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Every problem, in field order (name, email, message), so the first key is the first bad field (the mockup's `invalid`). */
export function validate(fields: Fields, why: Why): FieldErrors {
  const f = { name: fields.name.trim(), email: fields.email.trim(), message: fields.message.trim() };
  const e: FieldErrors = {};
  if (!f.name) e.name = why.name;
  if (!EMAIL_RE.test(f.email)) e.email = f.email ? why.emailBad : why.emailEmpty;
  if (f.message.length < 10) e.message = why.message;
  return e;
}

export const isValid = (f: Fields, why: Why) => Object.keys(validate(f, why)).length === 0;
