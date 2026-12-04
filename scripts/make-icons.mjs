// Renders brand SVGs to the PNG icons the PWA manifest and social sharing need.
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const mark = readFileSync("public/brand/mark.svg");
const maskable = readFileSync("public/brand/mark-maskable.svg");
const out = [
  [mark, 192, "public/icons/icon-192.png"], [mark, 512, "public/icons/icon-512.png"],
  [maskable, 512, "public/icons/maskable-512.png"], [maskable, 192, "public/icons/maskable-192.png"],
  [maskable, 180, "public/icons/apple-touch-icon.png"], [mark, 32, "public/icons/favicon-32.png"],
];
for (const [svg, size, file] of out) await sharp(svg, { density: 300 }).resize(size, size).png().toFile(file);
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d9a8"/><stop offset=".55" stop-color="#e59a5c"/><stop offset="1" stop-color="#8e4a2a"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#g)"/><circle cx="880" cy="300" r="120" fill="#fbe3b0" opacity=".9"/>
<path d="M0 420 L220 300 L380 380 L560 260 L760 360 L960 280 L1200 360 L1200 630 L0 630Z" fill="#3d6551"/>
<path d="M0 480 L260 410 L520 470 L800 400 L1200 470 L1200 630 L0 630Z" fill="#1f3a2e"/>
<text x="80" y="170" font-family="Georgia, serif" font-size="74" fill="#16291f" font-weight="700">FreedomOnWheels</text>
<text x="80" y="235" font-family="Georgia, serif" font-size="40" fill="#16291f">Rentals · San Diego County</text>
<text x="80" y="560" font-family="Georgia, serif" font-size="34" fill="#f4efe6" font-style="italic">Your Road. Your Adventure. Your Freedom.</text></svg>`;
await sharp(Buffer.from(og)).png().toFile("public/og-default.png");
writeFileSync("src/app/icon.svg", mark);
console.log("icons written");
