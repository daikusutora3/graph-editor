import assert from "node:assert/strict";
import { mock } from "bun:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages";
import { integrityCopy } from "@/features/graph-editor/i18n/integrity-copy";

let locale = "en";
mock.module("@/features/graph-editor/i18n/I18nProvider.tsx", () => ({
  useI18n: () => ({ locale, messages: messagesByLocale[locale] }),
}));
const { StarterSampleBody } =
  await import("@/features/graph-editor/ui/panels/StarterSamplePanel.tsx");
let applied = 0;
const onSampleApplied = () => applied++;
const render = () => StarterSampleBody({ onSampleApplied }).props.children;
const initial = render();
const Boundary = initial.type;
assert(
  Boundary.prototype instanceof React.Component,
  "The optional sample panel needs a local React error boundary",
);
const boundary = new Boundary(initial.props);
boundary.setState = (partial) => {
  boundary.state = { ...boundary.state, ...partial };
};
const gallery = () => {
  const suspense = boundary.render();
  assert.equal(suspense.type, React.Suspense);
  assert(
    renderToStaticMarkup(suspense.props.fallback).includes('aria-busy="true"'),
  );
  return suspense.props.children;
};
const firstGallery = gallery();
assert.equal(firstGallery.props.onSampleApplied, onSampleApplied);
boundary.props = render().props;
assert.equal(
  gallery().type,
  firstGallery.type,
  "Ordinary parent rerenders retain the gallery's lazy identity",
);
boundary.setState(
  Boundary.getDerivedStateFromError(new Error("Controlled chunk failure")),
);
const failureElement = boundary.render();
for (const language of ["ja", "en", "zh-Hans"]) {
  locale = language;
  const html = renderToStaticMarkup(failureElement);
  assert(html.includes('role="alert"'));
  assert(html.includes(messagesByLocale[language].starter.samplesLoadFailed));
  assert(html.includes(integrityCopy[language].retry));
}
const failureBody = failureElement.type(failureElement.props);
const retry = React.Children.toArray(failureBody.props.children).find(
  (element) => element.props.onClick,
);
assert(retry, "The local error panel offers an explicit retry");
retry.props.onClick();
assert.equal(boundary.state.failed, false, "Retry clears the failed state");
const retried = gallery();
assert.notEqual(
  retried.type,
  firstGallery.type,
  "Retry creates a fresh lazy request instead of replaying the cached rejection",
);
boundary.props = render().props;
assert.equal(gallery().type, retried.type);
assert.equal(retried.props.onSampleApplied, onSampleApplied);
assert.equal(
  applied,
  0,
  "Failure and retry never apply a sample or change the document",
);
console.log(
  "Sample gallery boundary passed (localized recovery, stable lazy identity and fresh retry)",
);
