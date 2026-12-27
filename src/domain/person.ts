/**
 * Turns the ways people write a Malaysian mobile number into one form.
 * 012-345 6789, 6012 345 6789, +60 12-345 6789 and 12-3456789 all become
 * +60123456789. Anything else gives null.
 */
export function normalisePhone(text: string): string | null {
  const compact = text.trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(compact)) return null;
  const digits = compact.replace(/^\+/, "").replace(/^00/, "");
  const national = digits.startsWith("60") ? digits.slice(2).replace(/^0/, "") : compact.startsWith("+") ? "" : digits.replace(/^0/, "");
  return /^1\d{8,9}$/.test(national) ? `+60${national}` : null;
}

/** +60123456789 becomes 012-345 6789, the way it is read aloud. */
export function displayPhone(phone: string): string {
  const national = phone.startsWith("+60") ? `0${phone.slice(3)}` : null;
  if (!national) return phone;
  const rest = national.slice(3);
  return `${national.slice(0, 3)}-${rest.slice(0, rest.length - 4)} ${rest.slice(-4)}`;
}

/** The shape of a MyKad number: six, two and four digits. The database refuses the same shape. */
export const looksLikeIdentityNumber = (text: string | null | undefined): boolean => /(^|\D)\d{6}[- ]?\d{2}[- ]?\d{4}(\D|$)/.test(text ?? "");
