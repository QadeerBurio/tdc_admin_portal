import * as XLSX from 'xlsx';
import { API_ORIGIN } from '../config/api';

function logoUrl(value) {
  const candidate = typeof value === 'object' ? value?.url || value?.secure_url : value;
  if (typeof candidate !== 'string' || !candidate.trim()) return null;
  try {
    const url = new URL(candidate, API_ORIGIN || window.location.origin);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function loadLogo(url) {
  return new Promise((resolve) => {
    const image = new Image();
    const finish = (result) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 5000);
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => finish(null);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const scale = 64 / Math.max(image.naturalWidth, image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        canvas.getContext('2d').drawImage(image, (64 - width) / 2, (64 - height) / 2, width, height);
        const base64 = canvas.toDataURL('image/png').split(',')[1];
        finish(Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)));
      } catch {
        finish(null);
      }
    };
    image.src = url;
  });
}

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006';

function addDrawings(workbook, pictures) {
  const { CFB } = XLSX;
  const archive = CFB.read(new Uint8Array(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const add = (path, xml) => CFB.utils.cfb_add(archive, path, encoder.encode(xml));
  const replace = (path, closing, xml) => {
    const entry = CFB.find(archive, `/${path}`);
    if (!entry) throw new Error(`Missing workbook part ${path}`);
    entry.content = encoder.encode(decoder.decode(Uint8Array.from(entry.content)).replace(closing, xml + closing));
    entry.size = entry.content.length;
  };
  const relationships = (entries) => `<Relationships xmlns="${PKG_REL}">${entries.join('')}</Relationships>`;
  const relationship = (id, type, target) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;

  const anchors = pictures.map(({ row, bytes }, index) => {
    const id = index + 1;
    CFB.utils.cfb_add(archive, `xl/media/logo${id}.png`, bytes);
    return `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>57150</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>57150</xdr:rowOff></xdr:from><xdr:ext cx="609600" cy="609600"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Brand logo ${id}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
  });
  add('xl/drawings/drawing1.xml', `<xdr:wsDr xmlns:xdr="${DRAWING}/spreadsheetDrawing" xmlns:a="${DRAWING}/main" xmlns:r="${REL}">${anchors.join('')}</xdr:wsDr>`);
  add('xl/drawings/_rels/drawing1.xml.rels', relationships(pictures.map((_, index) => relationship(`rId${index + 1}`, 'image', `../media/logo${index + 1}.png`))));
  replace('xl/worksheets/sheet1.xml', '</worksheet>', `<drawing xmlns:r="${REL}" r:id="rIdDrawing"/>`);
  const relationshipsPath = 'xl/worksheets/_rels/sheet1.xml.rels';
  const drawingRelationship = relationship('rIdDrawing', 'drawing', '../drawings/drawing1.xml');
  if (CFB.find(archive, `/${relationshipsPath}`)) {
    replace(relationshipsPath, '</Relationships>', drawingRelationship);
  } else {
    add(relationshipsPath, relationships([drawingRelationship]));
  }
  replace('[Content_Types].xml', '</Types>', '<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
  return new Uint8Array(CFB.write(archive, { type: 'array', fileType: 'zip', compression: true }));
}

export async function downloadBrandLogoReport(filename, title, brands) {
  const urls = brands.map((brand) => logoUrl(brand.logo));
  const uniqueUrls = [...new Set(urls.filter(Boolean))];
  const images = new Map();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, uniqueUrls.length) }, async () => {
    while (next < uniqueUrls.length) {
      const url = uniqueUrls[next++];
      images.set(url, await loadLogo(url));
    }
  }));

  const pictures = [];
  const fallback = [];
  const rows = brands.map((brand, index) => {
    const url = urls[index];
    const bytes = images.get(url);
    if (bytes) pictures.push({ row: index + 1, bytes });
    else if (url) fallback.push({ cell: `A${index + 2}`, url });
    return [bytes ? '' : url ? 'Open logo' : '', brand.brandName || brand.name, brand.brandApprovalStatus || brand.status, brand.category, brand.city, brand.address];
  });

  const sheet = XLSX.utils.aoa_to_sheet([['Logo', 'Brand', 'Status', 'Category', 'City', 'Address'], ...rows]);
  sheet['!cols'] = [15, 34, 18, 22, 20, 44].map((wch) => ({ wch }));
  sheet['!rows'] = [{ hpt: 22 }, ...rows.map(() => ({ hpt: 57 }))];
  sheet['!autofilter'] = { ref: sheet['!ref'] };
  fallback.forEach(({ cell, url }) => { sheet[cell].l = { Target: url }; });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, title);
  const bytes = pictures.length ? addDrawings(workbook, pictures) : XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const downloadUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}
