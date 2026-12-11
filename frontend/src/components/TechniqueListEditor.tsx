import { Box, Button, ButtonGroup, HStack, Stack, Text, Textarea } from '@chakra-ui/react';
import type { DraftTechnique } from '@recipe/types';
import { techniqueLabels } from '../lib/draft';

export type TechniqueRow = DraftTechnique & { key: string };

interface TechniqueListEditorProps {
  rows: TechniqueRow[];
  onChange(rows: TechniqueRow[]): void;
  newKey(): string;
}

export function TechniqueListEditor({ rows, onChange, newKey }: TechniqueListEditorProps) {
  const labels = techniqueLabels(rows);
  const update = (index: number, patch: Partial<TechniqueRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const move = (index: number, by: number) => {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };

  return (
    <Stack spacing={3}>
      {rows.length === 0 && <Text color="gray.600">No steps or notes yet.</Text>}
      {rows.map((row, index) => (
        <Box
          key={row.key}
          borderWidth="1px"
          borderLeftWidth="4px"
          borderLeftColor={row.kind === 'step' ? 'teal.500' : 'orange.300'}
          borderRadius="md"
          p={3}
          bg={row.kind === 'step' ? 'white' : 'orange.50'}
        >
          <Stack spacing={2}>
            <HStack justify="space-between" wrap="wrap" gap={2}>
              <Text fontWeight="semibold">{labels[index]}</Text>
              <ButtonGroup size="sm" isAttached variant="outline" aria-label={`${labels[index]} kind`}>
                <Button isActive={row.kind === 'step'} onClick={() => update(index, { kind: 'step' })}>
                  Step
                </Button>
                <Button isActive={row.kind === 'note'} onClick={() => update(index, { kind: 'note' })}>
                  Note
                </Button>
              </ButtonGroup>
            </HStack>
            <Textarea
              aria-label={labels[index]}
              value={row.text}
              rows={3}
              onChange={(e) => update(index, { text: e.target.value })}
            />
            <HStack spacing={1}>
              <Button size="sm" variant="ghost" isDisabled={index === 0} onClick={() => move(index, -1)}>
                Move up
              </Button>
              <Button size="sm" variant="ghost" isDisabled={index === rows.length - 1} onClick={() => move(index, 1)}>
                Move down
              </Button>
              <Button size="sm" variant="ghost" colorScheme="red" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
                Remove
              </Button>
            </HStack>
          </Stack>
        </Box>
      ))}
      <Button size="lg" variant="outline" onClick={() => onChange([...rows, { key: newKey(), kind: 'step', text: '' }])}>
        Add step
      </Button>
    </Stack>
  );
}
