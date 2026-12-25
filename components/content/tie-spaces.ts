/**
 * The Japanese and Chinese pages put a space beside numbers and Latin words. A line
 * must not break there: "1 行目", "頂点 4" and "JSON も" stay together. Text that
 * starts with such a space follows inline code, and stays with it.
 */
const TIED_SPACE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}] (?=\d)|\d (?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])|(?:^|[A-Za-z)]) (?=\p{Script=Hiragana})/gu;

export function tieSpaces(text: string) {
  return text.replace(TIED_SPACE, (pair) => pair.replace(" ", "\u00a0"));
}
