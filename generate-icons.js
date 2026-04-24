/**
 * Icon-Generator: Erzeugt PNG-Icons aus dem SVG.
 * Aufruf: node generate-icons.js
 * Benötigt Node.js, kein npm install nötig wenn canvas bereits vorhanden ist.
 * Alternativ: Das Script läuft auch direkt via Browser (siehe index.html Kommentar).
 *
 * Falls canvas nicht verfügbar: icon.svg wird direkt im manifest genutzt.
 */

const fs = require('fs');
const path = require('path');

// SVG-Inhalt lesen
const svgPath = path.join(__dirname, 'icon.svg');
const svgContent = fs.readFileSync(svgPath, 'utf8');

// Prüfen ob canvas-Modul verfügbar ist
let canvas;
try {
  canvas = require('canvas');
} catch (e) {
  console.log('canvas-Modul nicht gefunden. SVG wird direkt im manifest genutzt.');
  console.log('Für PNG-Erzeugung: npm install canvas (optional)');
  process.exit(0);
}

const { createCanvas, loadImage } = canvas;

async function generateIcon(size, filename) {
  const cvs = createCanvas(size, size);
  const ctx = cvs.getContext('2d');

  const svgDataUrl = 'data:image/svg+xml;base64,' + Buffer.from(svgContent).toString('base64');
  const img = await loadImage(svgDataUrl);
  ctx.drawImage(img, 0, 0, size, size);

  const buffer = cvs.toBuffer('image/png');
  fs.writeFileSync(path.join(__dirname, filename), buffer);
  console.log(`Erstellt: ${filename} (${size}x${size})`);
}

(async () => {
  await generateIcon(192, 'icon-192.png');
  await generateIcon(512, 'icon-512.png');
  await generateIcon(180, 'apple-touch-icon.png');
  console.log('Icons fertig!');
})();
