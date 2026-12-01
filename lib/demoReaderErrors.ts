const unsupportedEntityErrors = new Set(['EntityNotFound', 'ClassNotFound', 'IllegalPathOp', 'VectorResizeFailure']);

export function canUseAlternateDemoReader(error: unknown): boolean {
  return error instanceof Error && unsupportedEntityErrors.has(error.message);
}
