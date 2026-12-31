// How wide text is as the page's font draws it. The Shapes that place labels
// (WordCloud, MindMap) measure them here; where there is no canvas to measure
// with, a letter is taken as 0.55 em.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The page's font, once the element is on the page: text is measured in it. */
export function useFontFamily<T extends Element>(): [RefObject<T | null>, string] {
  const ref = useRef<T>(null);
  const [family, setFamily] = useState("");
  useLayoutEffect(() => {
    const element = ref.current;
    if (element !== null) setFamily(getComputedStyle(element).fontFamily);
  }, []);
  return [ref, family];
}

let canvas: CanvasRenderingContext2D | null | undefined;

export function textWidth(text: string, font: string): number {
  if (canvas === undefined) canvas = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (canvas === null) {
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 12);
    return text.length * size * 0.55;
  }
  canvas.font = font;
  return canvas.measureText(text).width;
}
