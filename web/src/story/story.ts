import type { DataIndex } from "../data.ts";
import { h } from "../dom.ts";

export class Story {
  constructor(root: HTMLElement, _index: DataIndex, _params: URLSearchParams, _go: (mode: "story" | "lab" | "quiz") => void) {
    root.append(h("div", { class: "loading" }, "Story chapters are being written."));
  }
  snapshot(): Record<string, unknown> {
    return {};
  }
  dispose(): void {}
}
