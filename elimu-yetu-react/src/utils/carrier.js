// Advisory check only — used to show a soft warning, never to block.
// Number portability means a prefix can't prove which network a line
// is on, and Safaricom keeps adding prefixes (nine new ones in
// August 2026), so keep this list in this one file and update it as
// allocations change. A false warning is harmless; the teacher
// confirms the number before submitting.
const SAFARICOM_PATTERNS = [
  /^07[0-2]\d/,     // 0700–0729
  /^074[0-3568]/,   // 0740–0743, 0745, 0746, 0748
  /^075[7-9]/,      // 0757–0759
  /^076[89]/,       // 0768, 0769
  /^079\d/,         // 0790–0799
  /^011\d/,         // 0110–0119
  /^014[0-3]/,      // 0140–0143
  /^018[0-2]/,      // 0180–0182
];

export const isLikelySafaricom = (phone) =>
  SAFARICOM_PATTERNS.some((pattern) => pattern.test(phone));