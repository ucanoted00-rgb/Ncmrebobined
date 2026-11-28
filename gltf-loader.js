// gltf-loader.js — carrega .gltf/.glb + texturas a partir de um ZIP
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import JSZip from 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm';

function normalizePath(p) {
  const parts = p.split('/');
  const stack = [];
  for (const part of parts) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}

export async function loadGltfFromZip(file) {
  const zip = await JSZip.loadAsync(file);
  const filePaths = Object.keys(zip.files).filter(p => !zip.files[p].dir);

  // Escolhe o .gltf/.glb de caminho mais curto como principal
  let mainFile = null;
  for (const p of filePaths) {
    if (/\.(gltf|glb)$/i.test(p)) {
      if (!mainFile || p.split('/').length < mainFile.split('/').length) {
        mainFile = p;
      }
    }
  }
  if (!mainFile) throw new Error('Nenhum arquivo .gltf ou .glb encontrado no ZIP.');

  // Extrai todos os arquivos para blob URLs
  const blobUrls = {};
  const allBlobs = new Set();
  for (const p of filePaths) {
    const blob = await zip.files[p].async('blob');
    const url = URL.createObjectURL(blob);
    blobUrls[p] = url;
    allBlobs.add(url);
    const base = p.split('/').pop();
    if (!(base in blobUrls)) blobUrls[base] = url;
  }

  const mainUrl = blobUrls[mainFile];
  const baseDir = mainFile.includes('/')
    ? mainFile.substring(0, mainFile.lastIndexOf('/') + 1) : '';
  const blobBase = mainUrl.substring(0, mainUrl.lastIndexOf('/') + 1);

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (allBlobs.has(url)) return url; // blob URL já extraído

    const tryLookup = (path) => {
      if (!path) return null;
      if (blobUrls[path]) return blobUrls[path];
      const norm = normalizePath(path);
      if (blobUrls[norm]) return blobUrls[norm];
      const base = path.split('/').pop();
      if (base && blobUrls[base]) return blobUrls[base];
      return null;
    };

    // Remove prefixo blob que o GLTFLoader possa ter aplicado
    const path = url.startsWith(blobBase) ? url.substring(blobBase.length) : url;

    let hit = tryLookup(path) || tryLookup(baseDir + path);
    if (hit) return hit;

    try {
      const decoded = decodeURIComponent(path);
      hit = tryLookup(decoded) || tryLookup(baseDir + decoded);
      if (hit) return hit;
    } catch {}

    return url;
  });

  try {
    const loader = new GLTFLoader(manager);
    return await loader.loadAsync(mainUrl);
  } finally {
    // Libera a memória: texturas/buffers já foram decodificados pelo loader
    allBlobs.forEach((u) => URL.revokeObjectURL(u));
  }
}