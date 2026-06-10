// Tiny re-export of the Bun global so the surrounding modules can import it
// instead of relying on the ambient global. Keeps imports explicit + lets
// the unit-test scaffolding mock `Bun.serve` if needed in a future sprint.

declare const Bun: {
  serve: (opts: unknown) => unknown
}

export const Bun_: typeof Bun = Bun
export { Bun_ as Bun }
