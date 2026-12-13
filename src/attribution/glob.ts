// On mismatch extend only the most recent star, one character at a time.
export function globMatch(pattern: string, text: string): boolean {
  let p = 0, i = 0, star = -1, start = 0;
  while (i < text.length) {
    if (pattern[p] === '*') {
      star = p++;
      start = i;
    } else if (pattern[p] === '?' || pattern[p] === text[i]) {
      p++;
      i++;
    } else if (star >= 0) {
      p = star + 1;
      i = ++start;
    } else return false;
  }
  while (pattern[p] === '*') p++;
  return p === pattern.length;
}
