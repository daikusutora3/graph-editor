/** Track headings in document order, with the same inset as native anchor navigation. */
export function observeReadingPosition(
  links: readonly { href: string }[],
  onChange: (href: string | undefined) => void,
) {
  const headings = links.flatMap(({ href }) => {
    const target = document.getElementById(href.slice(1));
    return target ? [{ href, target }] : [];
  });
  const first = headings[0];
  if (!first) return;

  let frame = 0;
  const update = () => {
    frame = 0;
    const inset =
      Number.parseFloat(getComputedStyle(first.target).scrollMarginTop) || 0;
    const atBottom =
      window.scrollY > 0 &&
      window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;

    if (atBottom) {
      // Several anchors can share the last possible scroll position. A link
      // to a visible heading should keep that row expanded and highlighted.
      const linked = headings.find(({ href }) => href === window.location.hash);
      const top = linked?.target.getBoundingClientRect().top;
      onChange(
        top !== undefined && top >= inset - 2 && top < window.innerHeight
          ? linked?.href
          : headings.at(-1)?.href,
      );
      return;
    }

    // Find the last heading past the sticky bar without measuring every row.
    let start = 0;
    let end = headings.length;
    while (start < end) {
      const mid = Math.floor((start + end) / 2);
      if (headings[mid]!.target.getBoundingClientRect().top > inset + 8)
        end = mid;
      else start = mid + 1;
    }
    onChange(headings[start - 1]?.href);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  update();
  const observer = new ResizeObserver(schedule);
  const article = first.target.closest("article");
  if (article) observer.observe(article);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("hashchange", schedule);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    window.removeEventListener("hashchange", schedule);
  };
}
