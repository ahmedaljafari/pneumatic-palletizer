import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('../plc/src/', import.meta.url);
export const loadSources = () => Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.st')).sort().map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));
