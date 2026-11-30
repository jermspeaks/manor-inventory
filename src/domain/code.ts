/** 31 unambiguous characters: no 0/1/i/l/o. 31^10 is about 2^49.5 possibilities. */
export const CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
export const CODE_LENGTH = 10;

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** Random, immutable item code used in QR URLs. Rejection sampling avoids modulo bias. */
export function generateCode(): string {
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  const out: string[] = [];
  while (out.length < CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 2))) {
      if (b < limit && out.length < CODE_LENGTH) out.push(CODE_ALPHABET[b % n]);
    }
  }
  return out.join("");
}

export function isCode(value: string): boolean {
  return CODE_RE.test(value);
}
