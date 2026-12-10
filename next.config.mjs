import path from 'node:path';

// The browser transcription page downloads its Whisper model from Hugging Face and the ONNX runtime from jsDelivr.
const dev = process.env.NODE_ENV === 'development';

const buildCsp = (relaxed) => [
  "default-src 'self'",
  // Next's dev runtime and the in-browser model page need eval; the production pages do not.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${relaxed || dev ? " 'unsafe-eval'" : ''} https://cdn.jsdelivr.net`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  relaxed
    ? "connect-src 'self' blob: data: https:"
    : "connect-src 'self' blob: data: https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

const baseHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Batch ids sit in the URL, so they must never leak through the Referer header.
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)' }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['mpg123-decoder'],
  // The PDF report embeds Amiri at runtime, so the font files have to ship with the function.
  outputFileTracingIncludes: { '/api/batches/[id]/report': ['./assets/fonts/*.ttf'] },
  experimental: { serverActions: { bodySizeLimit: '8mb' } },
  async headers() {
    return [
      // Every page except the two that run Whisper gets the strict policy.
      { source: '/((?!transcribe$).*)', headers: [{ key: 'Content-Security-Policy', value: buildCsp(false) }, ...baseHeaders] },
      // The home page transcribes audio for the speech comparison, and /transcribe does the
      // same for one file: both need the model and runtime downloads and a WASM worker.
      { source: '/', headers: [{ key: 'Content-Security-Policy', value: buildCsp(true) }, ...baseHeaders] },
      { source: '/transcribe', headers: [{ key: 'Content-Security-Policy', value: buildCsp(true) }, ...baseHeaders] }
    ];
  },
  webpack: (config) => {
    config.resolve.alias['@'] = path.resolve(process.cwd());
    return config;
  },
  turbopack: { resolveAlias: { '@/*': './*' } }
};
export default nextConfig;
