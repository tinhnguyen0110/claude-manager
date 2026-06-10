# Visual Regression Baselines — Sprint 6 / T35

Committed PNG snapshots for each Storybook story. Used by `packages/dashboard/e2e/visual-regression.spec.ts`
to detect layout shifts and unintentional styling changes.

## Adding a baseline

```bash
cd packages/dashboard
bun run storybook &
bunx playwright test e2e/visual-regression.spec.ts --update-snapshots
```

Commit the resulting `.png` files alongside the story file. CI will diff them on every PR.

## Tolerance rules

| Change                            | Action                                      |
| --------------------------------- | ------------------------------------------- |
| ≤ 2px pixel diff (font rendering) | Ignored (threshold in playwright.config.ts) |
| Layout shift > 2px                | **FAIL** — investigate                      |
| New colour outside token set      | **FAIL** — check tokens                     |
| Missing baseline                  | **FAIL** — run `--update-snapshots`         |

## Directory layout

```
visual-baselines/
├── CommandPalette/
│   ├── Closed.png
│   ├── Open--empty.png
│   └── Open--with-results.png
├── Field/
│   ├── Debounced--text.png
│   ├── SaveButton--text.png
│   └── ...
├── UnknownFieldsEditor/
├── JsonPreview/
├── ScopeToggle/
└── StatusIndicator/
```

Baselines are captured from the `chromium` browser, viewport 1280×800, dark mode (default).
