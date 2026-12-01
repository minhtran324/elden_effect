import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const studio = fileURLToPath(new URL('../../elden-live-effect-studio/', import.meta.url));
const audioDir = path.join(studio, 'public', 'uploads', 'audio');
const library = JSON.parse(fs.readFileSync(path.join(studio, 'soundboard.json'), 'utf8'));
if (!Array.isArray(library)) throw new Error('The soundboard must contain a list of saved sounds.');
const available = new Set(fs.readdirSync(audioDir, { withFileTypes: true })
  .filter(entry => entry.isFile() && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*\.mp3$/.test(entry.name))
  .map(entry => entry.name));
const clips = [];

function pack(file, sound) {
  if (!available.delete(file)) throw new Error(`Missing MP3 in the shared sound library: ${file}`);
  const audio = fs.readFileSync(path.join(audioDir, file));
  if (!audio.length) throw new Error(`Empty MP3 in the shared sound library: ${file}`);
  return { file, sha256: createHash('sha256').update(audio).digest('hex'), audio: audio.toString('base64'), ...(sound && { sound }) };
}

for (const { id, name, volume } of library) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || !name || !Number.isFinite(volume) || volume < 0 || volume > 1) {
    throw new Error('Invalid saved Sound Effect entry.');
  }
  clips.push(pack(id + '.mp3', { id, name, volume }));
}
for (const file of [...available].sort()) clips.push(pack(file));

const manifest = path.join(studio, 'public', 'builtin', 'sounds', 'library.json');
fs.writeFileSync(manifest, JSON.stringify(clips, null, 2) + '\n');
console.log(`Đã đóng gói ${clips.length} tệp MP3 và ${library.length} nút Sound Effect.`);
