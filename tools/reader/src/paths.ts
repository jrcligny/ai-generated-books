import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
/** Racine du dépôt (tools/reader/src → ../../..), surchargée par READER_ROOT. */
export const REPO_ROOT = process.env.READER_ROOT ? resolve(process.env.READER_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
