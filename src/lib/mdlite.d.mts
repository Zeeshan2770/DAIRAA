export type Inline = { t: 'text' | 'b' | 'i' | 'code' | 'a'; v: string; href?: string };
export type Block = { k: 'h'; level: number; text: string } | { k: 'p'; text: string } | { k: 'ul'; items: string[] } | { k: 'ol'; items: string[] } | { k: 'quote'; text: string } | { k: 'hr' } | { k: 'code'; text: string } | { k: 'table'; head: string[]; rows: string[][] };
export function parseInline(src: string): Inline[];
export function parseBlocks(text: string): Block[];
export function headingId(text: string): string;
export function tocOf(blocks: Block[]): { id: string; text: string }[];
export function readingMinutes(text: string): number;
export function inlineToHtml(src: string): string;
export function blocksToHtml(blocks: Block[]): string;
