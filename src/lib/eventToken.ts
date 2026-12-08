/** The private token of a registration lives in the URL fragment (#t=...), which browsers never send to servers or log in referrers. */
export function tokenFromHash(hash: string): string { const m = /(?:^#|&)t=([0-9a-f]{32,128})(?:&|$)/i.exec(hash); return m ? m[1] : ''; }
