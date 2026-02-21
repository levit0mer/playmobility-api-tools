export interface TransformConfig {
  internalHeaders: string[];
  internalPathPrefixes: string[];
  stripInternalSchemaFields: boolean;
  preserveXRequestId: boolean;
}

export interface PartnerProfile {
  name: string;
  slug: string;
  includeTags: string[];
  excludeTags: string[];
  additionalHeadersToStrip: string[];
  includeDeprecated: boolean;
}

export interface SpecTransformOptions {
  inputPath: string;
  outputPath: string;
  profile?: string;
  configPath?: string;
  dryRun?: boolean;
  verbose?: boolean;
}

export interface TransformResult {
  inputPath: string;
  outputPath: string;
  profile: string;
  headersRemoved: number;
  pathsIncluded: number;
  pathsExcluded: number;
  durationMs: number;
  warnings: string[];
}

export const DEFAULT_INTERNAL_HEADERS = [
  'X-Internal-Trace-Id',
  'X-Internal-Auth',
  'X-Internal-Region',
  'X-Internal-Request-Source',
  'X-Internal-Deployment-Id',
];

export const DEFAULT_INTERNAL_PATH_PREFIXES = [
  '/internal/',
  '/admin/',
  '/_health',
  '/_metrics',
];

export function loadTransformConfig(configPath: string): TransformConfig {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const raw = require(configPath);
  return {
    internalHeaders: raw.internalHeaders ?? DEFAULT_INTERNAL_HEADERS,
    internalPathPrefixes: raw.internalPathPrefixes ?? DEFAULT_INTERNAL_PATH_PREFIXES,
    stripInternalSchemaFields: raw.stripInternalSchemaFields ?? false,
    preserveXRequestId: raw.preserveXRequestId ?? true,
  };
}

export function loadPartnerProfile(profilePath: string): PartnerProfile {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const raw = require(profilePath);
  return {
    name: raw.name,
    slug: raw.slug,
    includeTags: raw.includeTags ?? [],
    excludeTags: raw.excludeTags ?? [],
    additionalHeadersToStrip: raw.additionalHeadersToStrip ?? [],
    includeDeprecated: raw.includeDeprecated ?? false,
  };
}
