// Unit test placeholder — proves Vitest harness wires up correctly.
// Real shared utility tests land in Sprint 2+.

import { describe, it, expect } from 'vitest'
import { CCM_PACKAGE_NAME } from './index.js'

describe('@ccm/shared (unit harness)', () => {
  it('exports CCM_PACKAGE_NAME constant', () => {
    expect(CCM_PACKAGE_NAME).toBe('@ccm/shared')
  })
})
