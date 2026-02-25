import * as path from 'path';
import * as fs from 'fs';
import { preparePublicSpec } from './prepare-public-spec';
import { PartnerProfile, TransformResult, loadPartnerProfile } from './config';
import { logger } from '../utils/logger';
import { findSpecFiles } from '../utils/file-utils';

const PARTNER_PROFILES_DIR = path.resolve(__dirname, '../../config/partners');

export interface BatchTransformOptions {
  specsDir: string;
  outputDir: string;
  profiles?: string[];
  dryRun?: boolean;
  verbose?: boolean;
}

export interface BatchTransformResult {
  results: TransformResult[];
  totalSpecs: number;
  totalProfiles: number;
  totalDurationMs: number;
  errors: Array<{ spec: string; profile: string; error: string }>;
}

function getAvailableProfiles(): PartnerProfile[] {
  const profiles: PartnerProfile[] = [];

  if (!fs.existsSync(PARTNER_PROFILES_DIR)) {
    return profiles;
  }

  const files = fs.readdirSync(PARTNER_PROFILES_DIR).filter(f => f.endsWith('.json'));
  for (const file of files) {
    try {
      const profile = loadPartnerProfile(path.join(PARTNER_PROFILES_DIR, file));
      profiles.push(profile);
    } catch (err) {
      logger.warn(`Failed to load profile ${file}: ${err}`);
    }
  }

  return profiles;
}

export async function buildPartnerSpecs(options: BatchTransformOptions): Promise<BatchTransformResult> {
  const startTime = Date.now();
  const results: TransformResult[] = [];
  const errors: Array<{ spec: string; profile: string; error: string }> = [];

  const specFiles = findSpecFiles(options.specsDir);
  logger.info(`Found ${specFiles.length} spec files in ${options.specsDir}`);

  let profiles: PartnerProfile[];
  if (options.profiles && options.profiles.length > 0) {
    profiles = options.profiles.map(slug => {
      const profilePath = path.join(PARTNER_PROFILES_DIR, `${slug}.json`);
      return loadPartnerProfile(profilePath);
    });
  } else {
    profiles = getAvailableProfiles();
  }

  if (profiles.length === 0) {
    logger.warn('No partner profiles found — running with default settings');
    profiles = [{
      name: 'Default',
      slug: 'default',
      includeTags: [],
      excludeTags: [],
      additionalHeadersToStrip: [],
      includeDeprecated: false,
    }];
  }

  logger.info(`Building specs for ${profiles.length} partner profiles`);

  for (const specFile of specFiles) {
    for (const profile of profiles) {
      const specName = path.basename(specFile, path.extname(specFile));
      const outputPath = path.join(
        options.outputDir,
        profile.slug,
        `${specName}.yaml`
      );

      const outputDir = path.dirname(outputPath);
      if (!options.dryRun && !fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      try {
        logger.info(`Transforming ${specName} for profile ${profile.slug}...`);
        const result = await preparePublicSpec({
          inputPath: specFile,
          outputPath,
          profile: profile.slug,
          dryRun: options.dryRun,
          verbose: options.verbose,
        });
        results.push(result);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        logger.error(`Failed to transform ${specName} for ${profile.slug}: ${errorMsg}`);
        errors.push({ spec: specName, profile: profile.slug, error: errorMsg });
      }
    }
  }

  return {
    results,
    totalSpecs: specFiles.length,
    totalProfiles: profiles.length,
    totalDurationMs: Date.now() - startTime,
    errors,
  };
}
