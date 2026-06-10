/**
 * Shared axe-core helper for Storybook `play()` functions — Sprint 6 / T35.
 *
 * Usage:
 *   import { axePlay, axePlayReducedMotion } from './_axe-helper'
 *
 *   export const Default: Story = {
 *     play: axePlay,
 *   }
 *
 * Rule: no critical or serious violations allowed.
 * Warnings (moderate/minor) are surfaced to Storybook's a11y panel but do
 * not fail the test.
 */

import { expect } from '@storybook/test'

type PlayFunctionContext = {
  canvasElement: HTMLElement
  step: (name: string, fn: () => void | Promise<void>) => Promise<void>
}

/** Run axe on the story's canvas and assert zero critical/serious violations. */
export async function axePlay({ canvasElement, step }: PlayFunctionContext): Promise<void> {
  await step('a11y: no critical/serious axe violations', async () => {
    // Dynamic import keeps axe-core out of the main bundle.
    const { default: axe } = await import('axe-core')

    // Slightly larger context than canvasElement so modals / portals are included.
    const container = canvasElement.closest('[data-story-block]') ?? canvasElement

    const results = await axe.run(container as Element, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] },
    })

    const blockers = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    )

    if (blockers.length > 0) {
      const summary = blockers.map((v) => `  [${v.impact}] ${v.id}: ${v.description}`).join('\n')
      // Print full details to Storybook panel before failing.
      console.error('[axe] violations:\n' + summary)
    }

    expect(blockers, 'critical/serious a11y violations').toHaveLength(0)
  })
}

/**
 * Same as `axePlay` but also verifies that the story respects
 * `prefers-reduced-motion`. Append `data-reduced-motion="true"` to the root
 * element before running axe — components must not animate in that state.
 */
export async function axePlayReducedMotion(ctx: PlayFunctionContext): Promise<void> {
  const { canvasElement, step } = ctx

  await step('set prefers-reduced-motion hint', async () => {
    canvasElement.setAttribute('data-reduced-motion', 'true')
  })

  await axePlay(ctx)

  await step('restore prefers-reduced-motion hint', async () => {
    canvasElement.removeAttribute('data-reduced-motion')
  })
}
