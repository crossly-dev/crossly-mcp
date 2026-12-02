/**
 * MCP tool titles from tool names (MCP 2025-06-18 `title`): sentence case, acronyms and brand spellings kept.
 * Split from annotations.ts, which re-exports titleFromName.
 */

/** Words a title keeps in a fixed spelling. */
const TITLE_WORDS: Readonly<Record<string, string>> = {
  ai: 'AI',
  api: 'API',
  cbx: 'CBX',
  crm: 'CRM',
  csv: 'CSV',
  dao: 'DAO',
  ebay: 'eBay',
  id: 'ID',
  ids: 'IDs',
  imap: 'IMAP',
  nft: 'NFT',
  nfts: 'NFTs',
  oauth: 'OAuth',
  p2p: 'P2P',
  pat: 'PAT',
  pdf: 'PDF',
  po: 'PO',
  pos: 'POS',
  qr: 'QR',
  rtmp: 'RTMP',
  sku: 'SKU',
  skus: 'SKUs',
  sms: 'SMS',
  tcg: 'TCG',
  ui: 'UI',
  url: 'URL',
  urls: 'URLs',
  ups: 'UPS',
  usps: 'USPS',
  vm: 'VM',
  '1099k': '1099-K',
  mm: 'MM',
  tod: 'TOD',
  ipfs: 'IPFS',
  ar: 'AR',
  vr: 'VR',
  mcp: 'MCP',
  ssh: 'SSH',
  dns: 'DNS',
  faq: 'FAQ',
  kyc: 'KYC',
  otp: 'OTP',
  usdc: 'USDC',
  eth: 'ETH',
  sol: 'SOL',
};

/** `bulk_delist_listings` → "Bulk delist listings" (sentence case, acronyms kept). */
export function titleFromName(name: string): string {
  const words = name.split(/[_-]+/).filter(Boolean);
  return words
    .map((w, i) => {
      const fixed = TITLE_WORDS[w.toLowerCase()];
      if (fixed) return fixed;
      return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    })
    .join(' ');
}
