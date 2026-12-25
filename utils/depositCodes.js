/** One-time codes that skip the $20 deposit (giveaway winners). */

// No 0/O, 1/I/L: these get read off a DM and typed on a phone.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 6;

export function newCode() {
  let out = "";
  while (out.length < LENGTH) {
    // Drop values past the last full multiple so every letter is equally likely.
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < 256 - (256 % ALPHABET.length)) out += ALPHABET[n % ALPHABET.length];
  }
  return `MYA-${out}`;
}

/** "mya 7k2 qxp" → "MYA-7K2QXP". Null when it can't be one of ours. */
export function cleanCode(typed) {
  const s = String(typed ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = s.length === LENGTH + 3 && s.startsWith("MYA") ? s.slice(3) : s;
  return body.length === LENGTH ? `MYA-${body}` : null;
}
