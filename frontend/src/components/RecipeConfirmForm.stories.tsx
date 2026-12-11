import type { Meta, StoryObj } from '@storybook/react';
import type { RecipeDraft } from '@recipe/types';
import { blankDraft } from '../lib/draft';
import { RecipeConfirmForm } from './RecipeConfirmForm';

const importedDraft: RecipeDraft = {
  title: 'Raspberry Thumbprint Cookies',
  servings: '24 cookies',
  prepMinutes: 20,
  cookMinutes: 11,
  totalMinutes: 61,
  category: 'Dessert',
  tags: ['cookies', 'christmas'],
  ingredients: [
    { raw: '1 cup unsalted butter, softened', quantity: 1, unit: 'cup', item: 'unsalted butter, softened' },
    { raw: '2 1/4 cups all purpose flour', quantity: 2.25, unit: 'cup', item: 'all purpose flour' },
    { raw: '1/3 cup raspberry jam', quantity: 1 / 3, unit: 'cup', item: 'raspberry jam', group: 'For the filling' },
  ],
  techniques: [
    { kind: 'step', text: 'Beat the butter and sugar until creamy, about 2 minutes.' },
    { kind: 'step', text: 'Roll into balls, press a thumbprint into each, and fill with jam.' },
    { kind: 'note', text: 'At high elevation, watch for cracking.' },
    { kind: 'step', text: 'Bake for 11 minutes.' },
  ],
  source: { type: 'url', value: 'https://example.com/thumbprint-cookies' },
};

const meta: Meta<typeof RecipeConfirmForm> = {
  title: 'Import/RecipeConfirmForm',
  component: RecipeConfirmForm,
  args: { warnings: [], saving: false, onSave: () => {}, onCancel: () => {} },
};
export default meta;

type Story = StoryObj<typeof RecipeConfirmForm>;

export const Imported: Story = {
  args: { initialDraft: importedDraft, warnings: ['Title was guessed from the first line.'] },
};

export const Blank: Story = {
  args: { initialDraft: blankDraft() },
};

export const Saving: Story = {
  args: { initialDraft: importedDraft, saving: true },
};

export const WithError: Story = {
  args: { initialDraft: importedDraft, error: "Couldn't reach the server." },
};
