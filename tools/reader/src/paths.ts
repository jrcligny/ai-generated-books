import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
/** Repository root (tools/reader/src → ../../..), overridable with READER_ROOT. */
export const REPO_ROOT = process.env.READER_ROOT ? resolve(process.env.READER_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
/** tools/reader */
export const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
