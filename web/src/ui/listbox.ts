// Keyboard rules for the dropdown picker. Pure: no DOM, so it can be tested alone.

export interface ListState {
  open: boolean;
  active: number;
}

/** What one key press does to a picker with `count` rows and `selected` chosen. */
export function listboxKey(
  state: ListState,
  key: string,
  count: number,
  selected: number,
): { state: ListState; pick?: number } {
  const last = Math.max(0, count - 1);
  if (!state.open) {
    if (key === "Enter" || key === " " || key === "ArrowDown" || key === "ArrowUp") {
      return { state: { open: true, active: Math.min(last, Math.max(0, selected)) } };
    }
    return { state };
  }
  switch (key) {
    case "ArrowDown":
      return { state: { open: true, active: Math.min(last, state.active + 1) } };
    case "ArrowUp":
      return { state: { open: true, active: Math.max(0, state.active - 1) } };
    case "Home":
      return { state: { open: true, active: 0 } };
    case "End":
      return { state: { open: true, active: last } };
    case "Enter":
    case " ":
      return { state: { open: false, active: state.active }, pick: state.active };
    case "Escape":
    case "Tab":
      return { state: { open: false, active: state.active } };
    default:
      return { state };
  }
}
