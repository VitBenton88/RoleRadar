/** A readable message for anything thrown (not every throw is an Error). */
export const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));
