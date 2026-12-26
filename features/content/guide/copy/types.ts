import type { EditorMode } from "@/features/graph-editor/shell/state/editor-state";

import type { CodeSample } from "../../shared/CodeSamples";

export type GuideSection = {
  id: string;
  navTitle: string;
  title: string;
  description?: string;
  subsections: GuideSubsection[];
};

type GuideSubsection = {
  id: string;
  title: string;
  navTitle?: string;
  text?: string;
  steps?: { title: string; description: string; mode?: EditorMode }[];
  items?: string[];
  formats?: CodeSample[];
  shortcuts?: true;
};

export type GuideCopy = {
  title: string;
  description: string;
  heading: string;
  skipToContent: string;
  sections: GuideSection[];
  faqTitle: string;
  faq: { question: string; answer: string }[];
};

export type GuideExampleCopy = {
  heading: string;
  navTitle: string;
  examples: readonly {
    navTitle: string;
    title: string;
    description: string;
    result: string;
  }[];
};
