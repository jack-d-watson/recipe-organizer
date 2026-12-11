import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import NextLink from 'next/link';
import { Box, Button, Container, Heading, Link, Stack, Text } from '@chakra-ui/react';
import type { ImportResult, Recipe, RecipeDraft } from '@recipe/types';
import { ImportInput } from '../components/ImportInput';
import { RecipeConfirmForm } from '../components/RecipeConfirmForm';
import { ApiError, saveRecipe } from '../lib/api';

type ImportState = { step: 'input' } | { step: 'confirm'; result: ImportResult } | { step: 'saved'; recipe: Recipe };

export default function ImportPage() {
  const [state, setState] = useState<ImportState>({ step: 'input' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  // A ref, not state, so a fast double tap can't start a second save before React re-renders.
  const savingRef = useRef(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [state.step]);

  const handleSave = async (draft: RecipeDraft) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      setState({ step: 'saved', recipe: await saveRecipe(draft) });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const startOver = () => {
    setError(undefined);
    setState({ step: 'input' });
  };

  return (
    <Box minH="100vh" bg="gray.50">
      <Head>
        <title>Import a recipe</title>
      </Head>
      <Box bg="teal.500" color="white" py={4} px={4}>
        <Container maxW="container.md" px={0}>
          <Link as={NextLink} href="/" fontWeight="semibold">
            Recipe organizer
          </Link>
        </Container>
      </Box>

      {state.step === 'input' && (
        <Container maxW="container.md" px={4} py={6}>
          <Heading size="lg" mb={1}>
            Import a recipe
          </Heading>
          <Text color="gray.600" mb={6}>
            Bring in a recipe from a web page, pasted text, or a PDF. You&apos;ll check it before it&apos;s saved.
          </Text>
          <ImportInput onImported={(result) => setState({ step: 'confirm', result })} />
        </Container>
      )}

      {state.step === 'confirm' && (
        <RecipeConfirmForm
          initialDraft={state.result.draft}
          warnings={state.result.warnings}
          saving={saving}
          error={error}
          onSave={handleSave}
          onCancel={startOver}
        />
      )}

      {state.step === 'saved' && (
        <Container maxW="container.md" px={4} py={10}>
          <Stack spacing={4}>
            <Heading size="lg">Saved {state.recipe.title}.</Heading>
            <Box>
              <Button size="lg" colorScheme="teal" onClick={startOver}>
                Import another
              </Button>
            </Box>
          </Stack>
        </Container>
      )}
    </Box>
  );
}
