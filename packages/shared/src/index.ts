// @ccm/shared — cross-package types and utilities.
// Real types/utilities will be filled in by later sprints; this is a Sprint 1 skeleton only.

export const CCM_PACKAGE_NAME = '@ccm/shared' as const

/** Reserved namespace for cross-package types added in Sprint 2+. */
export type CcmIdentifier = string & { readonly __brand: 'CcmIdentifier' }
