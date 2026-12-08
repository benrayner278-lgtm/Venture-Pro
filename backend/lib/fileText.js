// Works out what kind of file the owner attached, and gets its text when Claude cannot read the file directly.
// Photos and PDFs are passed to Claude as they are. Word, Excel, PowerPoint and plain text files are turned into text.
const mammoth = require('mammoth');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const TEXT_LIMIT = 40000;
const SHEET_EXTENSIONS = new Set(['xlsx', 'xlsm', 'xls', 'ods']);

const extensionOf = (name) => (String(name).split('.').pop() || '').toLowerCase();

// Word, PowerPoint and Excel files are zip archives. A small file can expand to far more than its size,
// so the archive is checked before anything unpacks it.
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2000;
const ZIP_TYPES = new Set(['docx', 'pptx', 'xlsx', 'xlsm', 'ods']);

const badFile = (message) => Object.assign(new Error(message), { expose: true, status: 400 });
const startsWith = (buffer, bytes, offset = 0) => bytes.every((byte, index) => buffer[offset + index] === byte);

// The first bytes must match the type the file claims to be. A renamed program or script is refused.
const matchesType = (buffer, file, ext) => {
  if (file.type === 'image/png' || ext === 'png') return startsWith(buffer, [0x89, 0x50, 0x4e, 0x47]);
  if (file.type === 'image/jpeg' || ext === 'jpg' || ext === 'jpeg') return startsWith(buffer, [0xff, 0xd8, 0xff]);
  if (file.type === 'image/gif' || ext === 'gif') return startsWith(buffer, [0x47, 0x49, 0x46, 0x38]);
  if (file.type === 'image/webp' || ext === 'webp') return startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8);
  if (file.type === 'application/pdf' || ext === 'pdf') return startsWith(buffer, [0x25, 0x50, 0x44, 0x46]);
  if (ZIP_TYPES.has(ext)) return startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]);
  return true;
};

// Refuses an archive with too many entries or too much data once unpacked. Reads only the archive's index.
const checkArchive = async (buffer, name) => {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files);
  const unpacked = entries.reduce((sum, entry) => sum + (entry._data?.uncompressedSize || 0), 0);
  if (entries.length > MAX_ARCHIVE_ENTRIES || unpacked > MAX_UNZIPPED_BYTES) {
    throw badFile(`${name} is too large once it is opened. Save a smaller copy and attach it again`);
  }
};

const decodeXml = (value) =>
  value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// Returns the file as { kind, text } or { kind: 'image' | 'pdf' } for files Claude reads directly.
// Throws an error with a message the owner can read when the file cannot be read.
const readFile = async (file) => {
  const ext = extensionOf(file.name);
  const buffer = Buffer.from(file.data, 'base64');
  if (!matchesType(buffer, file, ext)) {
    throw badFile(`${file.name} does not match its file type. Check it opens normally and attach it again`);
  }
  if (IMAGE_TYPES.has(file.type)) return { kind: 'image' };
  if (file.type === 'application/pdf' || ext === 'pdf') return { kind: 'pdf' };
  if (ZIP_TYPES.has(ext)) await checkArchive(buffer, file.name);

  if (ext === 'docx') {
    const { value } = await mammoth.extractRawText({ buffer });
    return { kind: 'text', text: value };
  }
  if (ext === 'pptx') {
    const zip = await JSZip.loadAsync(buffer);
    const slides = Object.keys(zip.files)
      .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    const parts = [];
    for (const path of slides) {
      const xml = await zip.file(path).async('string');
      const lines = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((match) => decodeXml(match[1]));
      parts.push(`Slide ${parts.length + 1}:\n${lines.join('\n')}`);
    }
    return { kind: 'text', text: parts.join('\n\n') };
  }
  if (SHEET_EXTENSIONS.has(ext)) {
    if (ext === 'xls' || ext === 'ods') throw badFile(`${file.name}: save it as .xlsx and attach it again`);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const parts = [];
    workbook.eachSheet((sheet) => {
      const rows = [];
      sheet.eachRow((row) => {
        const cells = row.values.slice(1).map((cell) => {
          if (cell && typeof cell === 'object') return cell.text || cell.result || '';
          return cell ?? '';
        });
        rows.push(cells.join(', '));
      });
      parts.push(`Sheet "${sheet.name}":\n${rows.join('\n')}`);
    });
    return { kind: 'text', text: parts.join('\n\n') };
  }
  // Old binary Office files (.doc, .ppt) and other binary formats cannot be read here.
  if (['doc', 'ppt'].includes(ext)) {
    throw Object.assign(new Error(`${file.name}: save it as .docx or .pptx and attach it again`), { expose: true, status: 400 });
  }
  // Anything else is read as text when it looks like text.
  const sample = buffer.subarray(0, 8000);
  if (sample.includes(0)) {
    throw Object.assign(new Error(`${file.name} is a file type the assistant cannot read. Try a photo, PDF, Word, Excel, PowerPoint or text file`), { expose: true, status: 400 });
  }
  return { kind: 'text', text: buffer.toString('utf8') };
};

// Like readFile, but a file that fails to parse gets a message that names it.
const prepareFile = async (file) => {
  try {
    const result = await readFile(file);
    return result.text === undefined ? result : { ...result, text: result.text.slice(0, TEXT_LIMIT) };
  } catch (error) {
    if (error.expose) throw error;
    throw Object.assign(new Error(`Could not read ${file.name}. Check the file opens normally and attach it again`), { expose: true, status: 400 });
  }
};

module.exports = { prepareFile, TEXT_LIMIT };
