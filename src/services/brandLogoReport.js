import { API_ORIGIN } from '../config/api';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ENTITIES[char]);

function logoUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, API_ORIGIN || window.location.origin);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

async function embedLogo(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!/^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/i.test(blob.type) || blob.size > 1024 * 1024) return null;
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadBrandLogoReport(filename, title, brands) {
  const urls = [...new Set(brands.map((brand) => logoUrl(brand.logo)).filter(Boolean))];
  const images = new Map();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, async () => {
    while (next < urls.length) {
      const url = urls[next++];
      images.set(url, await embedLogo(url));
    }
  }));

  const rows = brands.map((brand) => {
    const url = logoUrl(brand.logo);
    const image = images.get(url);
    const logo = image ? `<img src="${escape(image)}" alt="Brand logo">` : url ? `<a href="${escape(url)}" rel="noreferrer">Open logo</a>` : 'No logo';
    const values = [brand.brandName || brand.name, brand.brandApprovalStatus || brand.status, brand.category, brand.city, brand.address];
    return `<tr><td>${logo}</td>${values.map((value) => `<td>${escape(value)}</td>`).join('')}</tr>`;
  }).join('');

  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><style>body{font:15px system-ui;color:#181818;margin:24px}table{border-collapse:collapse;width:100%}td,th{padding:10px;text-align:left;border-bottom:1px solid #ddd}th{background:#ffe27a}img{width:64px;height:64px;object-fit:contain}</style>
<h1>${escape(title)}</h1><p>${brands.length} brands</p><table><thead><tr><th>Logo</th><th>Brand</th><th>Status</th><th>Category</th><th>City</th><th>Address</th></tr></thead><tbody>${rows}</tbody></table></html>`;
  const downloadUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}
