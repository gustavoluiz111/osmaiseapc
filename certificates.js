// Gerador de Certificados usando o modelo base PNG + empacotador ZIP sem dependências

const TEMPLATE_PATH = encodeURI("./Certificado workshop empresarial curso moderno azul (1).png");

let cachedTemplatePromise = null;

export function loadCertificateTemplate() {
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        cachedTemplatePromise = null;
        reject(new Error("Não foi possível carregar a imagem base do certificado."));
      };
      img.src = TEMPLATE_PATH;
    });
  }
  return cachedTemplatePromise;
}

const LOWER_PT_WORDS = new Set(["de", "da", "do", "dos", "das", "e"]);

export function toTitleCasePt(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word, index) => {
      if (index > 0 && LOWER_PT_WORDS.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

export function sanitizeFilename(name) {
  return String(name || "certificado")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 _-]+/g, "")
    .trim()
    .replace(/\s+/g, "_");
}

/**
 * Quebra um texto composto por segmentos [{ text, bold }] em linhas que cabem em maxWidth.
 */
function layoutRichLines(ctx, segments, maxWidth, fontSize, fontFamily) {
  const words = [];
  for (const seg of segments) {
    const tokens = seg.text.split(/(\s+)/);
    for (const token of tokens) {
      if (!token) continue;
      words.push({ text: token, bold: Boolean(seg.bold) });
    }
  }

  const measureToken = (tok) => {
    ctx.font = `${tok.bold ? 700 : 500} ${fontSize}px ${fontFamily}`;
    return ctx.measureText(tok.text).width;
  };

  const lines = [];
  let currentLine = [];
  let currentWidth = 0;

  for (const tok of words) {
    const isSpace = /^\s+$/.test(tok.text);
    if (isSpace && currentLine.length === 0) continue;

    const w = measureToken(tok);
    if (!isSpace && currentLine.length > 0 && currentWidth + w > maxWidth) {
      while (currentLine.length && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
        currentLine.pop();
      }
      lines.push(currentLine);
      currentLine = [tok];
      currentWidth = w;
    } else {
      currentLine.push(tok);
      currentWidth += w;
    }
  }

  if (currentLine.length) {
    while (currentLine.length && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
      currentLine.pop();
    }
    if (currentLine.length) lines.push(currentLine);
  }

  return lines;
}

/**
 * Renderiza o certificado preenchido em um <canvas> usando a imagem base.
 */
export async function renderCertificateCanvas({
  studentName,
  categoryTitle,
  width = 2500,
  subtitleText = "ganhou com ressalva"
}) {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const template = await loadCertificateTemplate();
  const aspect = template.naturalHeight / template.naturalWidth;
  const height = Math.round(width * aspect);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  ctx.drawImage(template, 0, 0, width, height);

  // Cobre a área do texto original ("Certificamos que Bernardo...") com a cor de fundo amostrada
  const sx = Math.round(0.64 * width);
  const sy = Math.round(0.44 * height);
  const pixel = ctx.getImageData(sx, sy, 1, 1).data;
  const bgColor = `rgb(${pixel[0]}, ${pixel[1]}, ${pixel[2]})`;

  const clearX = 0.33 * width;
  const clearY = 0.49 * height;
  const clearW = 0.65 * width;
  const clearH = 0.135 * height;
  ctx.fillStyle = bgColor;
  ctx.fillRect(clearX, clearY, clearW, clearH);

  // Texto dinâmico centralizado na área branca direita
  const centerX = 0.6604 * width;
  const centerY = 0.548 * height;
  const maxTextWidth = 0.57 * width;
  const fontFamily = `"Plus Jakarta Sans", system-ui, sans-serif`;
  const formattedName = toTitleCasePt(studentName);

  const segments = [
    { text: "Certificamos que ", bold: false },
    { text: formattedName, bold: true },
    { text: ` ${subtitleText} o prêmio de `, bold: false },
    { text: `‘${categoryTitle}’`, bold: true },
    { text: ".", bold: false }
  ];

  // Ajusta o tamanho da fonte se o nome/categoria passar de 3 linhas
  let fontSize = Math.round(0.0255 * width);
  let lines = layoutRichLines(ctx, segments, maxTextWidth, fontSize, fontFamily);
  while (lines.length > 3 && fontSize > Math.round(0.018 * width)) {
    fontSize -= Math.max(2, Math.round(0.0015 * width));
    lines = layoutRichLines(ctx, segments, maxTextWidth, fontSize, fontFamily);
  }

  const lineHeight = fontSize * 1.42;
  const totalBlockHeight = lines.length * lineHeight;
  let y = centerY - totalBlockHeight / 2 + fontSize * 0.85;

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#14193b";

  for (const line of lines) {
    let lineWidth = 0;
    for (const tok of line) {
      ctx.font = `${tok.bold ? 700 : 500} ${fontSize}px ${fontFamily}`;
      lineWidth += ctx.measureText(tok.text).width;
    }

    let x = centerX - lineWidth / 2;
    for (const tok of line) {
      ctx.font = `${tok.bold ? 700 : 500} ${fontSize}px ${fontFamily}`;
      ctx.fillText(tok.text, x, y);
      x += ctx.measureText(tok.text).width;
    }
    y += lineHeight;
  }

  return canvas;
}

export function canvasToBlob(canvas, type = "image/png") {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Falha ao gerar imagem do certificado."));
    }, type);
  });
}

// ============================================================
// GERADOR DE ARQUIVO .ZIP SEM DEPENDÊNCIAS (MÉTODO STORE)
// ============================================================
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipBlob(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const size = data.length;

    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // STORE (sem compressão extra para PNG)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    localParts.push(new Uint8Array(localHeader), data);

    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralParts.push(new Uint8Array(centralHeader));
    offset += 30 + nameBytes.length + size;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
    type: "application/zip"
  });
}
