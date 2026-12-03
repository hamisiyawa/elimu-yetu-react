// Turns user input into a safe, literal search string for $regex.
// - String() guards against arrays/objects arriving from the query string
// - slice() caps the length so a huge input can't make the query expensive
// - the replace escapes regex symbols like . * + ? ( ) [ ] so they match literally
const escapeRegex = (value, maxLength = 100) =>
  String(value).slice(0, maxLength).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = escapeRegex;