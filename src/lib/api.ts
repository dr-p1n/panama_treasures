// Product API — will connect to Cloudflare Worker after demo
const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

export async function fetchProducts() {
  if (!API_BASE) {
    // Fallback to local data during development
    const { watches } = await import('../data/watches');
    return watches.filter(p => p.status === 'Available');
  }

  const res = await fetch(`${API_BASE}/api/products`);
  if (!res.ok) throw new Error('Failed to fetch products');
  return res.json();
}

export async function fetchProduct(slug: string) {
  if (!API_BASE) {
    const { watches } = await import('../data/watches');
    return watches.find(p => p.slug === slug) || null;
  }

  const res = await fetch(`${API_BASE}/api/product/${slug}`);
  if (!res.ok) throw new Error('Failed to fetch product');
  return res.json();
}
