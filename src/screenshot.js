'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function commandExists(cmd) {
  const dirs = (process.env.PATH || '').split(path.delimiter);
  // Windows resolves `node` to node.exe etc. via PATHEXT.
  const exts = process.platform === 'win32' ? ['', ...(process.env.PATHEXT || '.EXE').split(';')] : [''];
  return dirs.some((dir) =>
    exts.some((ext) => {
      try {
        fs.accessSync(path.join(dir, cmd + ext), fs.constants.X_OK);
        return true;
      } catch {
        return false;
      }
    }),
  );
}

// Ordered by how well each tool does *region* capture (matches YAWF C++ detection order).
const TOOLS = [
  { bin: 'spectacle', args: (out) => ['-b', '-n', '-r', '-o', out] },
  { bin: 'gnome-screenshot', args: (out) => ['-a', '-f', out] },
  { bin: 'flameshot', args: (out) => ['gui', '-r', '-p', out] },
  { bin: 'maim', args: (out) => ['-s', out] },
  { bin: 'import', args: (out) => [out] }, // ImageMagick, prompts for a region via mouse
];

function validatePngDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24 || !buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) || buf.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('capture is not a PNG');
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (!width || !height || width > 10000 || height > 10000 || width * height > 50_000_000) throw new Error('screenshot dimensions are too large');
}

function detectTool() {
  // Windows: Snipping Tool via the ms-screenclip: URI, result lands on the clipboard.
  if (process.platform === 'win32') return 'ms-screenclip';
  if (commandExists('grim') && commandExists('slurp')) return 'grim-slurp';
  return TOOLS.find((t) => commandExists(t.bin))?.bin ?? null;
}

function runGrimSlurp(outFile) {
  return new Promise((resolve, reject) => {
    const slurp = spawn('slurp');
    let geometry = '';
    slurp.stdout.on('data', (d) => (geometry += d.toString()));
    slurp.on('error', reject);
    slurp.on('close', (code) => {
      geometry = geometry.trim();
      if (code !== 0 || !geometry) return reject(new Error('selection cancelled'));
      const grim = spawn('grim', ['-g', geometry, outFile]);
      grim.on('error', reject);
      grim.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`grim exited ${c}`))));
    });
  });
}

function runTool(tool, outFile) {
  const def = TOOLS.find((t) => t.bin === tool);
  return new Promise((resolve, reject) => {
    const proc = spawn(def.bin, def.args(outFile));
    proc.on('error', reject);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${def.bin} exited ${code}`))));
  });
}

// Snipping Tool has no "save to file" switch, it only copies to the clipboard.
// So: remember what's on the clipboard now, open the overlay, wait for a new image.
async function runScreenClip(clipboard, timeoutMs = 60000) {
  const before = clipboard.readImage().toPNG();
  spawn('explorer.exe', ['ms-screenclip:'], { detached: true, stdio: 'ignore' }).unref();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 300));
    const img = clipboard.readImage();
    if (!img.isEmpty()) {
      const png = img.toPNG();
      if (!png.equals(before)) {
        if (png.length > 20 * 1024 * 1024) throw new Error('screenshot is too large');
        validatePngDimensions(png);
        return png;
      }
    }
  }
  throw new Error('selection cancelled');
}

/** Runs the desktop's region-capture tool and returns a PNG Buffer, or null if none is installed. */
async function captureScreenshot({ clipboard } = {}) {
  const tool = detectTool();
  if (!tool) return null;
  if (tool === 'ms-screenclip') return runScreenClip(clipboard);

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yawf-screenshot-'));
  const outFile = path.join(tempDir, 'capture.png');
  try {
    if (tool === 'grim-slurp') {
      await runGrimSlurp(outFile);
    } else {
      await runTool(tool, outFile);
    }
    if (fs.statSync(outFile).size > 20 * 1024 * 1024) throw new Error('screenshot is too large');
    const buf = fs.readFileSync(outFile);
    validatePngDimensions(buf);
    return buf;
  } finally {
    fs.rm(tempDir, { recursive: true, force: true }, () => {});
  }
}

module.exports = { captureScreenshot, detectTool, commandExists, validatePngDimensions };
