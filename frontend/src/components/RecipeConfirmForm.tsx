import { FormEvent, KeyboardEvent, useRef, useState } from 'react';
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Box,
  Button,
  Container,
  FormControl,
  FormLabel,
  Heading,
  Input,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from '@chakra-ui/react';
import type { RecipeDraft } from '@recipe/types';
import { IngredientListEditor, IngredientRow } from './IngredientListEditor';
import { TechniqueListEditor, TechniqueRow } from './TechniqueListEditor';

export interface RecipeConfirmFormProps {
  initialDraft: RecipeDraft;
  warnings: string[];
  saving: boolean;
  error?: string;
  onSave(draft: RecipeDraft): void;
  onCancel(): void;
}

type TextField =
  | 'title'
  | 'description'
  | 'servings'
  | 'prepMinutes'
  | 'cookMinutes'
  | 'totalMinutes'
  | 'category'
  | 'cuisine'
  | 'tags'
  | 'approximateCost';

const SOURCE_LABELS: Record<RecipeDraft['source']['type'], string> = {
  url: 'Web page',
  text: 'Pasted text',
  pdf: 'PDF',
  manual: 'Entered by hand',
};

function optionalText(value: string): string | undefined {
  return value.trim() || undefined;
}

function optionalNumber(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function RecipeConfirmForm({ initialDraft, warnings, saving, error, onSave, onCancel }: RecipeConfirmFormProps) {
  const nextKey = useRef(0);
  const newKey = () => `row-${nextKey.current++}`;

  const [fields, setFields] = useState<Record<TextField, string>>(() => ({
    title: initialDraft.title,
    description: initialDraft.description ?? '',
    servings: initialDraft.servings ?? '',
    prepMinutes: initialDraft.prepMinutes?.toString() ?? '',
    cookMinutes: initialDraft.cookMinutes?.toString() ?? '',
    totalMinutes: initialDraft.totalMinutes?.toString() ?? '',
    category: initialDraft.category ?? '',
    cuisine: initialDraft.cuisine ?? '',
    tags: initialDraft.tags.join(', '),
    approximateCost: initialDraft.approximateCost?.toString() ?? '',
  }));
  const [ingredients, setIngredients] = useState<IngredientRow[]>(() =>
    initialDraft.ingredients.map((ingredient) => ({ ...ingredient, key: newKey() })),
  );
  const [techniques, setTechniques] = useState<TechniqueRow[]>(() =>
    initialDraft.techniques.map((technique) => ({ ...technique, key: newKey() })),
  );

  const field = (name: TextField) => ({
    value: fields[name],
    onChange: (e: { target: { value: string } }) => setFields((f) => ({ ...f, [name]: e.target.value })),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    onSave({
      title: fields.title.trim(),
      description: optionalText(fields.description),
      servings: optionalText(fields.servings),
      prepMinutes: optionalNumber(fields.prepMinutes),
      cookMinutes: optionalNumber(fields.cookMinutes),
      totalMinutes: optionalNumber(fields.totalMinutes),
      category: optionalText(fields.category),
      cuisine: optionalText(fields.cuisine),
      approximateCost: optionalNumber(fields.approximateCost),
      tags: fields.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      // Blank rows are dropped rather than rejected.
      ingredients: ingredients
        .filter(({ raw }) => raw.trim())
        .map(({ raw, group }) => ({ raw: raw.trim(), ...(group?.trim() ? { group: group.trim() } : {}) })),
      techniques: techniques.filter(({ text }) => text.trim()).map(({ kind, text }) => ({ kind, text: text.trim() })),
      source: initialDraft.source,
    });
  };

  // Enter in a single-line field would submit the form and save a half-finished recipe.
  const blockEnterSubmit = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  };

  return (
    <Container
      as="form"
      maxW="container.md"
      px={4}
      py={6}
      onSubmit={handleSubmit}
      onKeyDown={blockEnterSubmit}
      noValidate
    >
      <Stack spacing={8}>
        <Box>
          <Heading size="lg">Check the recipe</Heading>
          <Text mt={1} color="gray.600">
            Fix anything the import got wrong, then save.
          </Text>
        </Box>

        {warnings.length > 0 && (
          <Alert status="warning" borderRadius="md" alignItems="start">
            <AlertIcon />
            <AlertDescription>
              <Stack spacing={1}>
                {warnings.map((warning) => (
                  <Text key={warning}>{warning}</Text>
                ))}
              </Stack>
            </AlertDescription>
          </Alert>
        )}

        <Stack spacing={4}>
          <FormControl isRequired>
            <FormLabel>Title</FormLabel>
            <Input size="lg" {...field('title')} />
          </FormControl>
          <FormControl>
            <FormLabel>Description</FormLabel>
            <Textarea rows={2} {...field('description')} />
          </FormControl>
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <FormControl>
              <FormLabel>Servings</FormLabel>
              <Input size="lg" placeholder="For example, 2 dozen cookies" {...field('servings')} />
            </FormControl>
            <FormControl>
              <FormLabel>Approximate cost (USD)</FormLabel>
              <Input size="lg" type="number" inputMode="decimal" min={0} step="0.01" {...field('approximateCost')} />
            </FormControl>
          </SimpleGrid>
          <SimpleGrid columns={{ base: 3 }} spacing={3}>
            <FormControl>
              <FormLabel>Prep (min)</FormLabel>
              <Input size="lg" type="number" inputMode="numeric" min={0} {...field('prepMinutes')} />
            </FormControl>
            <FormControl>
              <FormLabel>Cook (min)</FormLabel>
              <Input size="lg" type="number" inputMode="numeric" min={0} {...field('cookMinutes')} />
            </FormControl>
            <FormControl>
              <FormLabel>Total (min)</FormLabel>
              <Input size="lg" type="number" inputMode="numeric" min={0} {...field('totalMinutes')} />
            </FormControl>
          </SimpleGrid>
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <FormControl>
              <FormLabel>Category</FormLabel>
              <Input size="lg" placeholder="For example, Dessert" {...field('category')} />
            </FormControl>
            <FormControl>
              <FormLabel>Cuisine</FormLabel>
              <Input size="lg" placeholder="For example, French" {...field('cuisine')} />
            </FormControl>
          </SimpleGrid>
          <FormControl>
            <FormLabel>Tags</FormLabel>
            <Input size="lg" placeholder="Separate tags with commas" {...field('tags')} />
          </FormControl>
          <Text color="gray.600">
            Source: {SOURCE_LABELS[initialDraft.source.type]}
            {initialDraft.source.value ? ` (${initialDraft.source.value})` : ''}
          </Text>
        </Stack>

        <Stack spacing={3}>
          <Heading size="md">Ingredients</Heading>
          <IngredientListEditor rows={ingredients} onChange={setIngredients} newKey={newKey} />
        </Stack>

        <Stack spacing={3}>
          <Heading size="md">Steps and notes</Heading>
          <TechniqueListEditor rows={techniques} onChange={setTechniques} newKey={newKey} />
        </Stack>

        {error && (
          <Alert status="error" borderRadius="md">
            <AlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Stack direction={{ base: 'column', sm: 'row' }} spacing={3}>
          <Button type="submit" size="lg" colorScheme="teal" isLoading={saving} isDisabled={saving} loadingText="Saving">
            Save recipe
          </Button>
          <Button size="lg" variant="ghost" onClick={onCancel} isDisabled={saving}>
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Container>
  );
}
