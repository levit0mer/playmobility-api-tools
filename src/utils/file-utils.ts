import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

const SPEC_EXTENSIONS = ['.yaml', '.yml', '.json'];

export function findSpecFiles(directory: string): string[] {
  const absDir = path.resolve(directory);

  if (!fs.existsSync(absDir)) {
    throw new Error(`Directory not found: ${absDir}`);
  }

  return fs.readdirSync(absDir)
    .filter(file => {
      const ext = path.extname(file).toLowerCase();
      return SPEC_EXTENSIONS.includes(ext);
    })
    .filter(file => {
      // skip expected output specs and any dotfiles
      return !file.startsWith('.') && !file.startsWith('_');
    })
    .map(file => path.join(absDir, file))
    .sort();
}

export function readYamlFile<T = Record<string, unknown>>(filePath: string): T {
  const content = fs.readFileSync(path.resolve(filePath), 'utf-8');
  return yaml.load(content) as T;
}

export function writeYamlFile(filePath: string, data: unknown): void {
  const absPath = path.resolve(filePath);
  const dir = path.dirname(absPath);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const content = yaml.dump(data, {
    indent: 2,
    lineWidth: 120,
    noRefs: true,
    sortKeys: false,
  });

  fs.writeFileSync(absPath, content, 'utf-8');
}

export function ensureDir(dirPath: string): void {
  const absPath = path.resolve(dirPath);
  if (!fs.existsSync(absPath)) {
    fs.mkdirSync(absPath, { recursive: true });
  }
}

export function getSpecName(filePath: string): string {
  return path.basename(filePath, path.extname(filePath));
}
