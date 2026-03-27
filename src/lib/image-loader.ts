// Custom image loader for Cloudflare Pages (next/image doesn't have a built-in Cloudflare loader)
export default function cloudflareLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}) {
  // External URLs — return as-is
  if (src.startsWith('http://') || src.startsWith('https://')) {
    return src;
  }
  // Local images
  return src;
}
