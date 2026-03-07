# @playmobility/api-spec-tools

Internal tooling for preparing Playmobility OpenAPI specs for external partner consumption.

## Overview

Playmobility's APIs use internal headers (`X-Internal-Trace-Id`, `X-Internal-Auth`, `X-Internal-Region`, etc.) for service mesh routing, distributed tracing, and internal auth. These headers must be stripped before publishing specs to partners.

This package wraps [@expediagroup/spec-transformer](https://www.npmjs.com/package/@expediagroup/spec-transformer) to automate the process of:

1. **Removing internal headers** from OpenAPI 3.x specs
2. **Validating** that no internal headers leak into published specs
3. **Generating partner-specific variants** (e.g., premium partners get additional endpoints)

## Quick Start

```bash
npm install
npm run transform:all
```

## Usage

### CLI

Transform a single spec:

```bash
npm run transform -- --spec specs/partner-booking-api.yaml --output dist/specs/partner-booking-api.yaml
```

Transform all specs:

```bash
npm run transform:all
```

Validate that published specs contain no internal headers:

```bash
npm run validate
```

Audit a spec for internal header usage:

```bash
npm run audit
```

### Programmatic

```typescript
import { preparePublicSpec } from '@playmobility/api-spec-tools';

const result = await preparePublicSpec({
  inputPath: 'specs/partner-booking-api.yaml',
  outputPath: 'dist/specs/partner-booking-api.yaml',
  profile: 'default',
});

console.log(`Removed ${result.headersRemoved} internal headers`);
```

### Partner Profiles

Partner profiles in `config/partners/` control which endpoints and headers are included:

- `default.json` — Standard partner access (strips all internal headers, excludes admin endpoints)
- `premium.json` — Premium partners (includes analytics endpoints, still strips internal headers)

## Project Structure

```
├── src/
│   ├── cli.ts                     # CLI entry point
│   ├── index.ts                   # Library exports
│   ├── transforms/
│   │   ├── prepare-public-spec.ts # Main transform pipeline
│   │   ├── partner-spec-builder.ts# Partner-specific spec variants
│   │   └── config.ts              # Transform configuration types
│   ├── validators/
│   │   ├── spec-validator.ts      # OpenAPI spec structural validation
│   │   └── header-audit.ts        # Internal header leak detection
│   └── utils/
│       ├── file-utils.ts          # YAML/JSON I/O helpers
│       └── logger.ts              # Structured logging
├── specs/                         # Source OpenAPI specs
│   ├── partner-booking-api.yaml
│   ├── fleet-management-api.yaml
│   └── expected/                  # Expected outputs for testing
├── config/
│   ├── transform-config.json      # Global transform settings
│   └── partners/                  # Partner profile configs
└── test/
```

## CI Integration

This tool runs in our CI pipeline on every merge to `main`. See `.github/workflows/transform-specs.yml` for the workflow that transforms, validates, and publishes specs to our partner portal.

## Known Issues

- Specs with deeply nested `$ref` chains may not have all headers resolved before filtering. We're tracking this upstream with the spec-transformer maintainers.

## Maintainers

- Tomer Levi — API Platform
- Dana Lev — Developer Experience
