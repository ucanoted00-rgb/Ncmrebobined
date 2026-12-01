// ==================== nexfile.js ====================
// Codificação/decodificação do formato .nex — arquivo de projeto do Nexus Engine (app de animação).
// Este módulo só cuida dos bytes: o conteúdo do projeto (cena, modelos, personagens, simulações)
// é montado em project-io.js e entregue aqui como um objeto JSON.
//
// =========================================================================
//  FORMATO .NEX — binário proprietário Nexus Engine
// =========================================================================
//
//  Offset  Tamanho  Campo
//  ------  -------  -----
//  0       7        Magic: 0x4E 45 58 55 53 33 44  ("NEXUS3D")
//  7       1        Versão do formato (atual: 0x03)
//  8       8        Salt aleatório (derivação de chave)
//  16      4        CRC32 do payload ofuscado (uint32 LE)
//  20      4        Comprimento do payload em bytes (uint32 LE)
//  24      N        Payload ofuscado com XOR keystream (salt + chave interna)
//
//  Payload (depois de desfazer o XOR):
//    v3: [1 byte de codec: 0 = JSON puro, 1 = JSON comprimido (deflate-raw)] + dados
//    v1/v2: sempre JSON comprimido (deflate-raw), sem byte de codec
//
//  O arquivo salvo é sempre v3. A leitura continua aceitando v1 e v2.
// =========================================================================

const NEX_MAGIC = [0x4E, 0x45, 0x58, 0x55, 0x53, 0x33, 0x44]; // "NEXUS3D"
const NEX_VERSION = 0x03;
const CODEC_RAW = 0;
const CODEC_DEFLATE = 1;

const APP_KEY = Uint8Array.from([
  0x6E, 0x33, 0x78, 0x75, 0x73, 0x5F, 0x73, 0x63,
  0x33, 0x6E, 0x65, 0x5F, 0x73, 0x65, 0x63, 0x72,
  0x65, 0x74, 0x5F, 0x76, 0x32, 0x21, 0x40, 0x23,
  0x24, 0x25, 0x5E, 0x26, 0x2A, 0x28, 0x29, 0x7E
]);

// ── CRC32 ─────────────────────────────────────────────────────────────────
const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c;
  }
  return t;
})();

function crc32(data) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) crc = CRC32_TABLE[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// ── Keystream (PRNG LCG derivado do salt + chave interna) ─────────────────
function deriveKeystream(salt, length) {
  let seed = 0;
  for (let i = 0; i < 8; i++) {
    seed ^= (salt[i] * APP_KEY[i % APP_KEY.length]);
    seed = Math.imul(seed, 0x5851F42D) + 0x14057B7EF767814F;
    seed = seed >>> 0;
  }
  const ks = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    ks[i] = (seed ^ APP_KEY[i % APP_KEY.length]) & 0xFF;
  }
  return ks;
}

function xorWith(data, ks) {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ ks[i];
  return out;
}

// ── Compressão / descompressão (deflate-raw via Streams API) ──────────────
// Escrita e leitura acontecem ao mesmo tempo: assim dados grandes não travam por contrapressão.
async function runStream(stream, data) {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const chunks = [];
  let total = 0;
  const writing = (async () => { await writer.write(data); await writer.close(); })();
  const reading = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
  })();
  await Promise.all([writing, reading]);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

const canCompress = () => typeof CompressionStream !== 'undefined';
const canDecompress = () => typeof DecompressionStream !== 'undefined';

// ── Objeto JSON → bytes .nex ──────────────────────────────────────────────
export async function encodeNex(jsonObj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(jsonObj));

  let codec = CODEC_RAW;
  let body = jsonBytes;
  if (canCompress()) {
    body = await runStream(new CompressionStream('deflate-raw'), jsonBytes);
    codec = CODEC_DEFLATE;
  }

  const payload = new Uint8Array(1 + body.length);
  payload[0] = codec;
  payload.set(body, 1);

  const salt = crypto.getRandomValues(new Uint8Array(8));
  const obfuscated = xorWith(payload, deriveKeystream(salt, payload.length));
  const crc = crc32(obfuscated);
  const len = obfuscated.length;

  const out = new Uint8Array(24 + len);
  let pos = 0;
  for (const b of NEX_MAGIC) out[pos++] = b;
  out[pos++] = NEX_VERSION;
  for (const b of salt) out[pos++] = b;
  out[pos++] = crc & 0xFF; out[pos++] = (crc >>> 8) & 0xFF; out[pos++] = (crc >>> 16) & 0xFF; out[pos++] = (crc >>> 24) & 0xFF;
  out[pos++] = len & 0xFF; out[pos++] = (len >>> 8) & 0xFF; out[pos++] = (len >>> 16) & 0xFF; out[pos++] = (len >>> 24) & 0xFF;
  out.set(obfuscated, pos);
  return out;
}

// ── Bytes .nex → objeto JSON ──────────────────────────────────────────────
export async function decodeNex(buffer) {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (data.length < 24) throw new Error('Arquivo inválido: pequeno demais para ser um .nex.');

  for (let i = 0; i < NEX_MAGIC.length; i++) {
    if (data[i] !== NEX_MAGIC[i]) throw new Error('Arquivo inválido: não é um projeto .nex do Nexus Engine.');
  }

  const version = data[7];
  if (version < 0x01 || version > NEX_VERSION) throw new Error(`Versão de projeto .nex não suportada: ${version}`);

  const salt = data.slice(8, 16);
  const crcExpected = (data[16] | (data[17] << 8) | (data[18] << 16) | (data[19] << 24)) >>> 0;
  const payloadLen = (data[20] | (data[21] << 8) | (data[22] << 16) | (data[23] << 24)) >>> 0;

  if (payloadLen < 1 || 24 + payloadLen > data.length) throw new Error('Arquivo .nex corrompido: comprimento inválido.');

  const obfuscated = data.slice(24, 24 + payloadLen);
  if (crc32(obfuscated) !== crcExpected) throw new Error('Arquivo .nex corrompido: checksum inválido.');

  const payload = xorWith(obfuscated, deriveKeystream(salt, obfuscated.length));

  let codec = CODEC_DEFLATE; // v1 e v2: sempre comprimido
  let body = payload;
  if (version >= 3) { codec = payload[0]; body = payload.subarray(1); }

  let jsonBytes;
  if (codec === CODEC_DEFLATE) {
    if (!canDecompress()) throw new Error('Este navegador não consegue descompactar o .nex (DecompressionStream indisponível).');
    try { jsonBytes = await runStream(new DecompressionStream('deflate-raw'), body); }
    catch { throw new Error('Arquivo .nex corrompido: falha ao descompactar.'); }
  } else if (codec === CODEC_RAW) {
    jsonBytes = body;
  } else {
    throw new Error(`Codec de projeto .nex desconhecido: ${codec}`);
  }

  try { return JSON.parse(new TextDecoder().decode(jsonBytes)); }
  catch { throw new Error('Arquivo .nex corrompido: conteúdo ilegível.'); }
}
