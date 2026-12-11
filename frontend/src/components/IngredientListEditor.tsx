import { Box, Button, FormControl, FormLabel, HStack, Input, Stack, Text } from '@chakra-ui/react';
import type { DraftIngredient } from '@recipe/types';

export type IngredientRow = DraftIngredient & { key: string };

interface IngredientListEditorProps {
  rows: IngredientRow[];
  onChange(rows: IngredientRow[]): void;
  newKey(): string;
}

export function IngredientListEditor({ rows, onChange, newKey }: IngredientListEditorProps) {
  const update = (index: number, patch: Partial<IngredientRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <Stack spacing={3}>
      {rows.length === 0 && <Text color="gray.600">No ingredients yet.</Text>}
      {rows.map((row, index) => (
        <Box key={row.key} borderWidth="1px" borderRadius="md" p={3} bg="white">
          <Stack spacing={2}>
            <FormControl>
              <FormLabel fontSize="sm" mb={1}>
                Ingredient {index + 1}
              </FormLabel>
              <Input size="lg" value={row.raw} onChange={(e) => update(index, { raw: e.target.value })} />
            </FormControl>
            <HStack align="end">
              <FormControl>
                <FormLabel fontSize="sm" mb={1}>
                  Group
                </FormLabel>
                <Input
                  placeholder="For example, Frosting"
                  value={row.group ?? ''}
                  onChange={(e) => update(index, { group: e.target.value })}
                />
              </FormControl>
              <Button variant="ghost" colorScheme="red" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
                Remove
              </Button>
            </HStack>
          </Stack>
        </Box>
      ))}
      <Button
        size="lg"
        variant="outline"
        onClick={() => onChange([...rows, { key: newKey(), raw: '', group: rows[rows.length - 1]?.group }])}
      >
        Add ingredient
      </Button>
    </Stack>
  );
}
