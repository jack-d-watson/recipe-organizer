import { FormEvent, useState } from 'react';
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Button,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  Textarea,
} from '@chakra-ui/react';
import type { ImportResult } from '@recipe/types';
import { ApiError, importFromPdf, importFromText, importFromUrl } from '../lib/api';
import { blankDraft } from '../lib/draft';

interface ImportInputProps {
  onImported(result: ImportResult): void;
}

export function ImportInput({ onImported }: ImportInputProps) {
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(0);
  const [error, setError] = useState<string>();

  const run = (load: () => Promise<ImportResult>) => async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      onImported(await load());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Panels stay mounted while hidden, so the alert is rendered only in the active tab.
  const errorAlert = (panel: number) =>
    error &&
    tab === panel && (
    <Alert status="error" borderRadius="md">
      <AlertIcon />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );

  return (
    <Stack spacing={6}>
      <Tabs
        variant="soft-rounded"
        colorScheme="teal"
        isFitted
        index={tab}
        onChange={(index) => {
          setTab(index);
          setError(undefined);
        }}
      >
        <TabList>
          <Tab>Web page</Tab>
          <Tab>Text</Tab>
          <Tab>PDF</Tab>
        </TabList>
        <TabPanels>
          <TabPanel px={0}>
            <Stack as="form" spacing={4} onSubmit={run(() => importFromUrl(url))}>
              <FormControl>
                <FormLabel>Recipe web address</FormLabel>
                <Input
                  size="lg"
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </FormControl>
              {errorAlert(0)}
              <Button type="submit" size="lg" colorScheme="teal" isLoading={busy} isDisabled={!url.trim()}>
                Import web page
              </Button>
            </Stack>
          </TabPanel>
          <TabPanel px={0}>
            <Stack as="form" spacing={4} onSubmit={run(() => importFromText(text))}>
              <FormControl>
                <FormLabel>Recipe text</FormLabel>
                <Textarea
                  rows={10}
                  placeholder="Paste the whole recipe, including the Ingredients and Instructions headings."
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </FormControl>
              {errorAlert(1)}
              <Button type="submit" size="lg" colorScheme="teal" isLoading={busy} isDisabled={!text.trim()}>
                Import text
              </Button>
            </Stack>
          </TabPanel>
          <TabPanel px={0}>
            <Stack as="form" spacing={4} onSubmit={run(() => importFromPdf(file as File))}>
              <FormControl>
                <FormLabel>Recipe PDF</FormLabel>
                <Input
                  size="lg"
                  type="file"
                  accept="application/pdf,.pdf"
                  p={2}
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </FormControl>
              {errorAlert(2)}
              <Button type="submit" size="lg" colorScheme="teal" isLoading={busy} isDisabled={!file}>
                Import PDF
              </Button>
            </Stack>
          </TabPanel>
        </TabPanels>
      </Tabs>
      <HStack justify="space-between" borderTopWidth="1px" pt={4} wrap="wrap" gap={3}>
        <Text color="gray.600">Typing it in yourself?</Text>
        <Button size="lg" variant="outline" onClick={() => onImported({ draft: blankDraft(), warnings: [] })}>
          Start blank
        </Button>
      </HStack>
    </Stack>
  );
}
