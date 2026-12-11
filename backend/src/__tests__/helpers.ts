import { readFileSync } from 'fs';
import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Express } from 'express';
import { createApp, AppDeps } from '../app';
import type { RecipeDraft } from '../recipe/types';

export async function makeTestApp(
  overrides: Partial<AppDeps> = {},
): Promise<{ app: Express; dataDir: string }> {
  const dataDir = await mkdtemp(join(tmpdir(), 'recipe-organizer-'));
  const fetchPage = async () => {
    throw new Error('fetchPage is not set up in this test');
  };
  const app = createApp({ dataDir, fetchPage, ...overrides });
  return { app, dataDir };
}

export function makeDraft(overrides: Partial<RecipeDraft> = {}): RecipeDraft {
  return {
    title: 'Thumbprint Cookies',
    ingredients: [{ raw: '1 cup butter' }, { raw: '1/3 cup jam', group: 'Filling' }],
    techniques: [
      { kind: 'step', text: 'Mix the butter and sugar.' },
      { kind: 'step', text: 'Bake for 11 minutes.' },
      { kind: 'note', text: 'The dough freezes well.' },
    ],
    tags: ['cookies'],
    source: { type: 'text' },
    ...overrides,
  };
}

export function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf8');
}
