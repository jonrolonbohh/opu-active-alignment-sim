import { h } from "./dom.ts";

export class Quiz {
  constructor(root: HTMLElement, _go: (mode: "story" | "lab" | "quiz") => void) {
    root.append(h("div", { class: "loading" }, "Quiz is being written."));
  }
  snapshot(): Record<string, unknown> {
    return {};
  }
  dispose(): void {}
}
