import { describe, expect, it } from 'vitest';
import { isReceiptPath, receiptPath, sniffReceipt } from './receipts';

const bytes = (...n: number[]) => new Uint8Array(n);
describe('receipts', () => {
  it('recognises PDF, PNG, JPEG and WebP by their first bytes', () => {
    expect(sniffReceipt(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31))).toBe('application/pdf');
    expect(sniffReceipt(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffReceipt(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffReceipt(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe('image/webp');
  });
  it('rejects anything else, whatever the file is called', () => {
    expect(sniffReceipt(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffReceipt(new TextEncoder().encode('MZ executable renamed receipt.pdf'))).toBeNull();
    expect(sniffReceipt(bytes())).toBeNull();
  });
  it('builds paths that match the storage policy and validates them', () => {
    const id = '123e4567-e89b-12d3-a456-426614174000'; const uid = '223e4567-e89b-12d3-a456-426614174000';
    expect(receiptPath('donations', 'application/pdf', id)).toBe(`donations/${id}.pdf`);
    expect(isReceiptPath(receiptPath(uid, 'image/jpeg', id))).toBe(true);
    expect(isReceiptPath('../etc/passwd')).toBe(false);
    expect(isReceiptPath(`other/${id}.png`)).toBe(false);
    expect(isReceiptPath(`${uid}/${id}.svg`)).toBe(false);
  });
});
