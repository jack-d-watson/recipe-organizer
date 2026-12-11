import type { RecipeDraft, Technique } from '@recipe/types';

export function blankDraft(): RecipeDraft {
  return { title: '', ingredients: [], techniques: [], tags: [], source: { type: 'manual' } };
}

/** Display labels for a technique list; steps and notes are numbered separately. */
export function techniqueLabels(techniques: Pick<Technique, 'kind'>[]): string[] {
  let steps = 0;
  let notes = 0;
  return techniques.map(({ kind }) => (kind === 'step' ? `Step ${++steps}` : `Note ${++notes}`));
}
