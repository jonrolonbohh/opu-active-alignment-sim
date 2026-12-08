// Entry point: three tabs (Story, Lab, Quiz) over one set of exported data.

import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "katex/dist/katex.min.css";
import "./style.css";

import { loadIndex } from "./data.ts";
import type { DataIndex } from "./data.ts";
import { clear, h } from "./dom.ts";
import { Lab } from "./lab.ts";
import { Quiz } from "./quiz.ts";
import { Story } from "./story/story.ts";
import { applyTheme, THEME } from "./theme.ts";

type Mode = "story" | "lab" | "quiz";
const MODES: { id: Mode; label: string }[] = [
  { id: "story", label: "Story" },
  { id: "lab", label: "Lab" },
  { id: "quiz", label: "Quiz" },
];
const REPO = "https://github.com/jonrolonbohh/opu-active-alignment-sim";

interface View {
  dispose(): void;
  snapshot(): Record<string, unknown>;
}

/** What automated checks can see: window.__opu */
interface TestHook {
  ready: boolean;
  errors: string[];
  mode: Mode;
  state(): Record<string, unknown>;
  renderStats(): unknown;
}

const hook: TestHook = {
  ready: false,
  errors: [],
  mode: "story",
  state: () => ({}),
  renderStats: () => null,
};
(window as unknown as { __opu: TestHook }).__opu = hook;
window.addEventListener("error", (event) => hook.errors.push(String(event.message)));
window.addEventListener("unhandledrejection", (event) => hook.errors.push(String(event.reason)));

const LOGO =
  '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="' + THEME.panel + '"/>' +
  '<path d="M4 22c5 0 6-12 12-12s7 12 12 12" fill="none" stroke="' + THEME.blue + '" stroke-width="2.4" stroke-linecap="round"/>' +
  '<circle cx="16" cy="10" r="2.6" fill="' + THEME.orange + '"/></svg>';

function start(index: DataIndex): void {
  const app = document.querySelector<HTMLElement>("#app");
  if (!app) return;
  const params = new URLSearchParams(location.search);
  const main = h("main", { id: "main" });
  const tabs = h("nav", { class: "tabs", role: "tablist", "aria-label": "Sections" });
  const brand = h("div", { class: "brand" });
  brand.innerHTML = LOGO;
  brand.append(h("span", { class: "brand-name" }, "OPU active alignment"));
  app.append(
    h(
      "header",
      { class: "topbar" },
      brand,
      tabs,
      h("span", { class: "spacer" }),
      h(
        "a",
        { class: "repo", href: REPO, target: "_blank", rel: "noopener" },
        h("span", { class: "repo-long" }, "Source on GitHub"),
        h("span", { class: "repo-short" }, "Source"),
      ),
    ),
    main,
  );

  let view: View | null = null;
  const show = (mode: Mode, fromUrl = false): void => {
    view?.dispose();
    clear(main);
    hook.mode = mode;
    for (const tab of tabs.querySelectorAll("button")) {
      tab.setAttribute("aria-selected", String(tab.dataset.mode === mode));
    }
    const query = fromUrl ? params : new URLSearchParams();
    if (!fromUrl) {
      const url = new URL(location.href);
      url.search = "";
      url.searchParams.set("mode", mode);
      history.replaceState(null, "", url);
    }
    const go = (target: Mode) => show(target);
    if (mode === "lab") {
      const lab = new Lab(main, index, query);
      view = lab;
      hook.renderStats = () => lab.renderStats();
    } else if (mode === "quiz") {
      view = new Quiz(main, go);
      hook.renderStats = () => null;
    } else {
      view = new Story(main, index, query, go);
      hook.renderStats = () => null;
    }
    hook.state = () => ({ mode, ...view?.snapshot() });
    window.scrollTo(0, 0);
  };

  for (const { id, label } of MODES) {
    const tab = h("button", { class: "tab", role: "tab", "data-mode": id, "data-testid": `tab-${id}` }, label);
    tab.addEventListener("click", () => show(id));
    tabs.append(tab);
  }
  const requested = params.get("mode") as Mode | null;
  show(MODES.some((m) => m.id === requested) ? (requested as Mode) : "story", true);
  hook.ready = true;
}

applyTheme(document.documentElement);
loadIndex()
  .then(start)
  .catch((error: unknown) => {
    hook.errors.push(String(error));
    const app = document.querySelector<HTMLElement>("#app");
    app?.append(
      h(
        "div",
        { class: "error-box" },
        "Could not load the simulation data. Run `uv run python scripts/build_web_assets.py` and reload. ",
        String(error),
      ),
    );
  });
