import {
  sampleGraphGroups,
  type SampleGraphGroupKey,
  type SampleGraphItem,
} from "./registry";

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‐‑–—−]/g, "-");
}

/** Build each sample's multilingual search text on its first non-empty query. */
export function createSampleSearch(
  translations: (
    group: SampleGraphGroupKey,
    kind: SampleGraphItem["kind"],
  ) => string[],
) {
  const index = new Map<SampleGraphItem, string>();
  return (query: string, category: SampleGraphGroupKey | "all") => {
    const groups =
      category === "all"
        ? sampleGraphGroups
        : sampleGraphGroups.filter((group) => group.key === category);
    const normalized = normalize(query).trim();
    if (!normalized) return groups;
    const words = normalized.split(/\s+/);
    return groups
      .map(({ key, samples }) => ({
        key,
        samples: samples.filter((sample) => {
          let text = index.get(sample);
          if (text === undefined) {
            text = normalize(
              [
                sample.kind,
                sample.label,
                sample.subtitle,
                sample.searchTerms ?? "",
                ...translations(key, sample.kind),
              ].join(" "),
            );
            index.set(sample, text);
          }
          return words.every((word) => text.includes(word));
        }),
      }))
      .filter((group) => group.samples.length);
  };
}
