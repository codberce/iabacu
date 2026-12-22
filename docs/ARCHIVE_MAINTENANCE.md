# Archive maintenance

This guide is for maintainers changing the Bac or mathematics olympiad corpus.
Ordinary application development does not require these commands.

## Archive policy

Use current, reachable Ministry archives where available. Older official papers
may come from a vetted archive mirror when the manifest retains the source URL
and checksum. County and private practice tests are excluded from the Bac
archive. Official government exam documents are public and reusable. For any
non-government source, confirm its redistribution terms before importing it.

## Bac imports

```bash
pnpm import:all-exams
pnpm validate:exams
pnpm build:bac-index
```

The import downloads PDFs into `public/exams`, extracts text into
`src/data/exam-text`, and updates provenance manifests under `src/data`.
Subject-specific import scripts are available in `package.json`.

## Olympiad imports

`pnpm import:olympiad:mate-info` is a no-network dry run over the seeded sources
in `scripts/olympiad-local-sources.json`. Run the apply variant only after
confirming the source rights:

```bash
pnpm import:olympiad:mate-info:apply
pnpm validate:olympiad
pnpm build:olympiad-index
```

`src/data/olympiad.json` is the full provenance manifest. Application requests
use the compact generated index and never parse PDFs.

## Cloudflare R2 storage

Preview a Bac migration without credentials, or upload and finalize it with the
bucket-scoped credentials from `.env.local`:

```bash
pnpm storage:bac:migrate -- --dry-run
pnpm storage:bac:migrate
pnpm storage:bac:finalize
pnpm storage:bac:finalize -- --apply
```

The finalize preview must succeed before applying the generated immutable Bac
metadata.

Olympiad PDFs and extracted text are stored as immutable content-addressed
objects:

```text
olympiad/pdf/<sha256>.pdf
olympiad/text/<sha256>.txt
```

Configure a bucket-scoped read/write token and the variables documented in
`.env.example`, then run:

```bash
pnpm storage:olympiad:extract
pnpm storage:olympiad:migrate
```

The migration is checksum-verifying, deduplicated, and resumable through local
`.cache` state. It uses OCR when a PDF has no embedded text. After every object
has been independently verified, preview and explicitly apply local cleanup:

```bash
pnpm storage:olympiad:finalize
pnpm storage:olympiad:finalize --apply
```

The finalizer refuses to remove local PDFs until uploads are complete and the
public base URL matches the migration state.

## Operational checks

```bash
pnpm audit:archives
pnpm check:links:internal
pnpm check:archive-health -- --json=archive-health.json --markdown=archive-health.md
```

The weekly GitHub Actions workflow runs archive health checks with repository
secrets. Generated reports, temporary downloads, and migration state must not
be committed.
