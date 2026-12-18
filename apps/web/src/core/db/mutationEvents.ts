export const MUTATION_ERROR_EVENT = 'aether:mutation-error';

export function dispatchMutationError(error: unknown): void {
  const message =
    error instanceof Error ? error.message : 'A local data operation failed';
  window.dispatchEvent(
    new CustomEvent(MUTATION_ERROR_EVENT, {
      detail: { message },
    }),
  );
}
