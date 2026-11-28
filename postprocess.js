// postprocess.js — Pipeline HDR: God Rays volumétricos + Bloom + Tone Mapping
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import {
  GOD_RAYS_VERTEX_SHADER,
  GOD_RAYS_VOLUME_FRAGMENT_SHADER,
  GOD_RAYS_COMPOSITE_FRAGMENT_SHADER
} from './godrays-shaders.js';

const TONE_MAPPINGS = {
  NoToneMapping:         THREE.NoToneMapping,
  LinearToneMapping:     THREE.LinearToneMapping,
  ReinhardToneMapping:   THREE.ReinhardToneMapping,
  CineonToneMapping:     THREE.CineonToneMapping,
  ACESFilmicToneMapping: THREE.ACESFilmicToneMapping
};

/**
 * God Rays volumétricos (ray marching 3D com sombras reais).
 *
 * Por que tem um depth pass próprio: o EffectComposer já cria seus render targets (com MSAA)
 * antes do efeito ser ligado, e o Three r160 só anexa uma DepthTexture ao framebuffer na
 * criação do target. Atribuir `target.depthTexture` depois não faz nada, e o shader acabava
 * lendo profundidade vazia. Aqui a profundidade é renderizada num target PRÓPRIO, criado já
 * com a DepthTexture, só enquanto o efeito está ligado.
 */
export class GodRaysPass extends Pass {
  constructor(scene, camera, options = {}) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = true;
    this.clear = false;
    this.lightRoot = null;
    this.lightSource = null;
    this.resolutionScale = THREE.MathUtils.clamp(Number(options.resolutionScale ?? 0.5), 0.25, 1);
    this.clipAtGround = options.clipAtGround ?? true;
    this.groundY = options.groundY ?? 0;
    this.depthTarget = null;
    this._warnedShadowFormat = false;
    this._worldPosition = new THREE.Vector3();
    this._targetPosition = new THREE.Vector3();
    this._lightDirection = new THREE.Vector3();
    this._cameraPosition = new THREE.Vector3();
    this._rayColor = new THREE.Color(options.color ?? '#fff0d2');
    this._hidden = [];
    this._solids = [];    // malhas opacas: entram no 1º passe (material de profundidade único)
    this._cutouts = [];   // malhas com recorte (alphaTest): entram num 2º passe que respeita o alpha
    this._alphaDepth = new WeakMap();
    this._collectNonOccluders = (object) => {
      if (!(object.isMesh || object.isLine || object.isPoints || object.isSprite)) return;
      if (!this._isDepthOccluder(object)) { object.visible = false; this._hidden.push(object); return; }
      if (this._hasAlphaCutout(object)) { object.visible = false; this._hidden.push(object); this._cutouts.push(object); }
      else this._solids.push(object);
    };

    // Textura branca 1×1: substitui o shadow map quando não há um (tudo iluminado).
    this._fallbackTexture = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType
    );
    this._fallbackTexture.needsUpdate = true;

    // Só escreve profundidade: sem cor, qualquer lado da face (a profundidade mais próxima vence).
    this.depthMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.depthMaterial.toneMapped = false;
    this.depthMaterial.fog = false;

    this.uniforms = {
      tDepth: { value: this._fallbackTexture },
      tShadowMap: { value: this._fallbackTexture },
      uInverseProjectionMatrix: { value: new THREE.Matrix4() },
      uCameraWorldMatrix: { value: new THREE.Matrix4() },
      uLightMatrix: { value: new THREE.Matrix4() },
      uCameraPosition: { value: new THREE.Vector3() },
      uLightPosition: { value: new THREE.Vector3() },
      uLightDirection: { value: new THREE.Vector3(0, -1, 0) },
      uVolumeColor: { value: new THREE.Color(0xffffff) },
      uShadowTexelSize: { value: new THREE.Vector2(1, 1) },
      uVolumeSize: { value: new THREE.Vector2(1, 1) },
      uDepthSize: { value: new THREE.Vector2(1, 1) },
      uIntensity: { value: options.intensity ?? 2.8 },
      uDensity: { value: options.density ?? 0.18 },
      uAnisotropy: { value: options.anisotropy ?? 0.28 },
      uExtinction: { value: options.extinction ?? 0.3 },
      uMaxDistance: { value: options.maxDistance ?? 60 },
      uLightRange: { value: 18 },
      uLightGain: { value: 1 },
      uSpotCosOuter: { value: Math.cos(Math.PI / 6) },
      uSpotCosInner: { value: Math.cos(Math.PI / 8) },
      uShadowBias: { value: -0.00015 },
      uShadowRadius: { value: 1.5 },
      uGroundY: { value: this.groundY },
      uGroundClip: { value: this.clipAtGround ? 1 : 0 },
      uScatterScale: { value: options.scatterScale ?? 0.2 },
      uSamples: { value: options.samples ?? 24 },
      uLightType: { value: 0 },
      uHasDepth: { value: 0 },
      uHasShadow: { value: 0 }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: GOD_RAYS_VERTEX_SHADER,
      fragmentShader: GOD_RAYS_VOLUME_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this.fsQuad = new FullScreenQuad(this.material);

    this.compositeUniforms = {
      tDiffuse: { value: null },
      tVolume: { value: null },
      tDepth: this.uniforms.tDepth,
      uVolumeSize: this.uniforms.uVolumeSize,
      uDepthSize: this.uniforms.uDepthSize,
      uNear: { value: camera.near ?? 0.1 },
      uFar: { value: camera.far ?? 1000 },
      uHasDepth: this.uniforms.uHasDepth
    };
    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: this.compositeUniforms,
      vertexShader: GOD_RAYS_VERTEX_SHADER,
      fragmentShader: GOD_RAYS_COMPOSITE_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this.compositeQuad = new FullScreenQuad(this.compositeMaterial);

    // Volume em meia resolução (RGB = luz espalhada, A = transmitância). Nearest: a composição
    // faz a própria reamostragem ponderada por profundidade.
    this.volumeTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    });
    this.enabled = false;
  }

  setLightSource(source) {
    if (source && (source === this.lightRoot || source === this.lightSource)) return;
    this.lightRoot = source?.userData?.light ? source : null;
    this.lightSource = this.lightRoot ? this.lightRoot.userData.light : source;
  }

  setIntensity(value) {
    this.uniforms.uIntensity.value = THREE.MathUtils.clamp(Number(value), 0, 5);
  }

  setDensity(value) {
    this.uniforms.uDensity.value = THREE.MathUtils.clamp(Number(value), 0.005, 1.2);
  }

  setAnisotropy(value) {
    this.uniforms.uAnisotropy.value = THREE.MathUtils.clamp(Number(value), -0.2, 0.9);
  }

  setQuality(samples) {
    const allowed = [12, 24, 40];
    const requested = Number(samples);
    this.uniforms.uSamples.value = allowed.includes(requested) ? requested : 24;
  }

  setColor(value) {
    this._rayColor.set(value);
  }

  setGroundClip(enabled, groundY = this.groundY) {
    this.clipAtGround = !!enabled;
    this.groundY = Number(groundY) || 0;
    this.uniforms.uGroundClip.value = this.clipAtGround ? 1 : 0;
    this.uniforms.uGroundY.value = this.groundY;
  }

  /** Objetos que NÃO devem bloquear os raios: helpers, contornos, grid, gizmo e vidros. */
  _isDepthOccluder(object) {
    if (!object.isMesh) return false;
    if (object.userData?.isOutline || object.userData?.noVolumetricOcclusion) return false;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return materials.some((m) => m && m.visible !== false && m.depthWrite !== false &&
      !(m.transparent && m.opacity < 0.5));
  }

  /** Material com recorte (folhas, grades, cartões): a profundidade precisa respeitar o alpha da textura. */
  _hasAlphaCutout(object) {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return materials.some((m) => m && m.alphaTest > 0 && (m.map || m.alphaMap));
  }

  _depthMaterialFor(material) {
    if (!(material && material.alphaTest > 0 && (material.map || material.alphaMap))) return this.depthMaterial;
    let entry = this._alphaDepth.get(material);
    if (!entry) {
      entry = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
      entry.toneMapped = false;
      entry.fog = false;
      this._alphaDepth.set(material, entry);
    }
    if (entry.map !== material.map || entry.alphaMap !== material.alphaMap) {
      entry.map = material.map; entry.alphaMap = material.alphaMap; entry.needsUpdate = true;
    }
    entry.alphaTest = material.alphaTest;
    return entry;
  }

  /** 2º passe de profundidade: só as malhas com recorte, descartando os pixels transparentes. */
  _renderCutoutDepth(renderer) {
    const cutouts = this._cutouts;
    if (!cutouts.length) return;
    const swaps = [];
    for (const solid of this._solids) solid.visible = false;
    try {
      for (const mesh of cutouts) {
        swaps.push([mesh, mesh.material]);
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map((m) => this._depthMaterialFor(m))
          : this._depthMaterialFor(mesh.material);
        mesh.visible = true;
      }
      this.scene.overrideMaterial = null;
      renderer.autoClear = false; // acumula sobre a profundidade do 1º passe
      renderer.render(this.scene, this.camera);
    } finally {
      for (const [mesh, material] of swaps) { mesh.material = material; mesh.visible = false; }
      for (const solid of this._solids) solid.visible = true;
    }
  }

  /** Lê a luz atual e preenche as uniforms. Retorna false se não há nada a desenhar. */
  _prepareLight() {
    const light = this.lightSource;
    const rootVisible = !this.lightRoot || this.lightRoot.visible;
    const isSpot = light?.isSpotLight === true;
    const isDirectional = light?.isDirectionalLight === true;
    if (!light || !light.visible || !rootVisible || (!isSpot && !isDirectional)) return false;
    if (!(Number(light.intensity) > 0)) return false;

    if (this.lightRoot) this.lightRoot.updateWorldMatrix(true, true);
    light.target?.updateWorldMatrix?.(true, false);
    light.getWorldPosition(this._worldPosition);
    if (light.target) {
      light.target.getWorldPosition(this._targetPosition);
      this._lightDirection.subVectors(this._targetPosition, this._worldPosition).normalize();
    } else {
      light.getWorldDirection(this._lightDirection).normalize();
    }

    const u = this.uniforms;
    u.uLightPosition.value.copy(this._worldPosition);
    u.uLightDirection.value.copy(this._lightDirection);
    u.uVolumeColor.value.copy(this._rayColor).multiply(light.color);
    // Intensidade em candela pode ir de 1 a centenas: compressão logarítmica evita estourar.
    u.uLightGain.value = Math.log2(1 + Math.max(0, Number(light.intensity) || 0));
    u.uLightType.value = isSpot ? 0 : 1;

    if (isSpot) {
      u.uSpotCosOuter.value = Math.cos(light.angle);
      u.uSpotCosInner.value = Math.cos(light.angle * (1 - THREE.MathUtils.clamp(light.penumbra, 0, 1)));
      // distance = 0 significa alcance infinito no Three; o shadow camera define o limite real.
      u.uLightRange.value = light.distance > 0 ? light.distance : (light.shadow?.camera?.far ?? 100);
    } else {
      u.uLightRange.value = 100000;
    }

    const shadow = light.shadow;
    const shadowMap = shadow?.map;
    if (light.castShadow && shadowMap?.texture && shadow.matrix && !shadowMap.depthTexture) {
      u.tShadowMap.value = shadowMap.texture;
      u.uLightMatrix.value.copy(shadow.matrix);
      u.uShadowTexelSize.value.set(1 / Math.max(1, shadowMap.width), 1 / Math.max(1, shadowMap.height));
      u.uShadowBias.value = Number(shadow.bias ?? -0.00015);
      u.uShadowRadius.value = THREE.MathUtils.clamp(Number(shadow.radius ?? 1.5), 0.5, 3.0);
      u.uHasShadow.value = 1;
    } else {
      if (shadowMap?.depthTexture && !this._warnedShadowFormat) {
        this._warnedShadowFormat = true;
        console.warn('GodRaysPass: este Three.js usa shadow map com depth texture; os raios ficam sem oclusão. ' +
          'O projeto foi feito para o Three r160 (shadow map RGBA empacotado).');
      }
      u.tShadowMap.value = this._fallbackTexture;
      u.uHasShadow.value = 0;
    }

    this.camera.updateMatrixWorld(true);
    u.uInverseProjectionMatrix.value.copy(this.camera.projectionMatrixInverse);
    u.uCameraWorldMatrix.value.copy(this.camera.matrixWorld);
    this.camera.getWorldPosition(this._cameraPosition);
    u.uCameraPosition.value.copy(this._cameraPosition);
    this.compositeUniforms.uNear.value = this.camera.near;
    this.compositeUniforms.uFar.value = this.camera.far;

    u.uMaxDistance.value = isSpot
      ? Math.min(this._cameraPosition.distanceTo(this._worldPosition) + u.uLightRange.value + 2.0, 600.0)
      : 60.0;
    return true;
  }

  _createDepthTarget(width, height) {
    // A DepthTexture precisa existir ANTES do primeiro uso do target.
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    depthTexture.format = THREE.DepthFormat;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    depthTexture.generateMipmaps = false;
    return new THREE.WebGLRenderTarget(width, height, {
      format: THREE.RedFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
      depthTexture
    });
  }

  _disposeDepthTarget() {
    if (!this.depthTarget) return;
    this.depthTarget.depthTexture?.dispose?.();
    this.depthTarget.dispose();
    this.depthTarget = null;
  }

  _ensureTargets(width, height) {
    const volumeWidth = Math.max(1, Math.floor(width * this.resolutionScale));
    const volumeHeight = Math.max(1, Math.floor(height * this.resolutionScale));
    if (this.volumeTarget.width !== volumeWidth || this.volumeTarget.height !== volumeHeight) {
      this.volumeTarget.setSize(volumeWidth, volumeHeight);
    }
    // Recriar (em vez de redimensionar) o depth target garante que a DepthTexture acompanhe o tamanho.
    if (!this.depthTarget || this.depthTarget.width !== width || this.depthTarget.height !== height) {
      this._disposeDepthTarget();
      this.depthTarget = this._createDepthTarget(width, height);
    }
    this.uniforms.uVolumeSize.value.set(volumeWidth, volumeHeight);
    this.uniforms.uDepthSize.value.set(width, height);
  }

  /** Renderiza só a profundidade da cena (sem sombras, sem cor) para o target próprio. */
  _renderDepth(renderer) {
    const scene = this.scene;
    const hidden = this._hidden;
    hidden.length = 0;
    this._solids.length = 0;
    this._cutouts.length = 0;
    scene.traverseVisible(this._collectNonOccluders);

    const previous = {
      target: renderer.getRenderTarget(),
      autoClear: renderer.autoClear,
      shadowAutoUpdate: renderer.shadowMap.autoUpdate,
      background: scene.background,
      override: scene.overrideMaterial
    };
    try {
      renderer.shadowMap.autoUpdate = false; // o mapa de sombra já foi gerado pelo RenderPass
      renderer.autoClear = true;
      scene.background = null;
      scene.overrideMaterial = this.depthMaterial;
      renderer.setRenderTarget(this.depthTarget);
      renderer.render(scene, this.camera);
      this._renderCutoutDepth(renderer);
    } finally {
      scene.overrideMaterial = previous.override;
      scene.background = previous.background;
      renderer.shadowMap.autoUpdate = previous.shadowAutoUpdate;
      renderer.autoClear = previous.autoClear;
      renderer.setRenderTarget(previous.target);
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
    }
  }

  setSize() {
    // Os tamanhos são acompanhados a cada frame em _ensureTargets (a partir do readBuffer).
  }

  /** Libera a memória do depth target quando o efeito é desligado. */
  releaseResources() {
    this._disposeDepthTarget();
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this._prepareLight()) {
      this.needsSwap = false; // nada a desenhar: o composer mantém o buffer atual
      return;
    }
    this.needsSwap = true;

    this._ensureTargets(Math.max(1, readBuffer.width | 0), Math.max(1, readBuffer.height | 0));
    this._renderDepth(renderer);
    this.uniforms.tDepth.value = this.depthTarget.depthTexture;
    this.uniforms.uHasDepth.value = 1;

    renderer.setRenderTarget(this.volumeTarget);
    this.fsQuad.render(renderer);

    this.compositeUniforms.tDiffuse.value = readBuffer.texture;
    this.compositeUniforms.tVolume.value = this.volumeTarget.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.compositeQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.compositeMaterial.dispose();
    this.depthMaterial.dispose();
    this.fsQuad.dispose();
    this.compositeQuad.dispose();
    this.volumeTarget.dispose();
    this._disposeDepthTarget();
    this._fallbackTexture.dispose();
  }
}

export class PostProcessing {
  constructor(renderer, scene, camera, options = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = renderer.getSize(new THREE.Vector2());
    this._width = size.x;
    this._height = size.y;
    this._pixelRatio = renderer.getPixelRatio();

    this.bloomSettings = {
      strength: options.strength ?? 1.5,
      radius: options.radius ?? 0.4,
      threshold: options.threshold ?? 0.85,
      resolutionScale: options.resolutionScale ?? 1.0
    };

    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: options.samples ?? 4,
      depthBuffer: true,
      stencilBuffer: false
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(this._pixelRatio);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.godRaysPass = new GodRaysPass(scene, camera, options.godRays ?? {});
    this.godRaysPass.enabled = options.godRaysEnabled ?? false;
    this.composer.addPass(this.godRaysPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(2, Math.floor(size.x * this._pixelRatio * this.bloomSettings.resolutionScale * 2)),
        Math.max(2, Math.floor(size.y * this._pixelRatio * this.bloomSettings.resolutionScale * 2))
      ),
      this.bloomSettings.strength,
      this.bloomSettings.radius,
      this.bloomSettings.threshold
    );
    this.bloomPass.enabled = options.bloomEnabled ?? false;
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.toneMapping = 'NoToneMapping';
    this.toneMappingExposure = 1.0;
    this.setToneMapping(options.toneMapping ?? 'NoToneMapping', options.toneMappingExposure ?? 1.0);
    this._syncBloomSize();
  }

  /* ---------- God Rays ---------- */
  setGodRaysEnabled(enabled) {
    const next = !!enabled;
    // Desligado: libera o depth target próprio (só existe enquanto o efeito está ativo).
    if (!next && this.godRaysPass.enabled) this.godRaysPass.releaseResources();
    this.godRaysPass.enabled = next;
  }

  setGodRaysSource(source) {
    this.godRaysPass.setLightSource(source);
  }

  setGodRaysIntensity(intensity) {
    this.godRaysPass.setIntensity(intensity);
  }

  setGodRaysDensity(density) {
    this.godRaysPass.setDensity(density);
  }

  setGodRaysAnisotropy(value) {
    this.godRaysPass.setAnisotropy(value);
  }

  setGodRaysQuality(samples) {
    this.godRaysPass.setQuality(samples);
  }

  setGodRaysColor(color) {
    this.godRaysPass.setColor(color);
  }

  setGodRaysGroundClip(enabled, groundY) {
    this.godRaysPass.setGroundClip(enabled, groundY);
  }

  /* ---------- Bloom ---------- */
  setBloomEnabled(enabled) {
    this.bloomPass.enabled = !!enabled;
  }

  setBloomStrength(strength) {
    this.bloomSettings.strength = THREE.MathUtils.clamp(strength, 0, 5);
    this.bloomPass.strength = this.bloomSettings.strength;
  }

  setBloomRadius(radius) {
    this.bloomSettings.radius = THREE.MathUtils.clamp(radius, 0, 1);
    this.bloomPass.radius = this.bloomSettings.radius;
  }

  setBloomThreshold(threshold) {
    this.bloomSettings.threshold = THREE.MathUtils.clamp(threshold, 0, 1);
    this.bloomPass.threshold = this.bloomSettings.threshold;
  }

  setBloomResolutionScale(scale) {
    this.bloomSettings.resolutionScale = THREE.MathUtils.clamp(scale, 0.25, 1);
    this._syncBloomSize();
  }

  /* ---------- Tone Mapping ---------- */
  setToneMapping(name, exposure = this.toneMappingExposure) {
    if (!(name in TONE_MAPPINGS)) {
      console.warn(`Tone mapping desconhecido: "${name}". Usando NoToneMapping.`);
      name = 'NoToneMapping';
    }
    this.toneMapping = name;
    this.toneMappingExposure = exposure;
    this._applyToneMapping();
  }

  setToneMappingExposure(exposure) {
    this.toneMappingExposure = THREE.MathUtils.clamp(exposure, 0.01, 10);
    this._applyToneMapping();
  }

  _applyToneMapping() {
    this.renderer.toneMapping = TONE_MAPPINGS[this.toneMapping];
    this.renderer.toneMappingExposure = this.toneMappingExposure;
  }

  /* ---------- Render / Resize ---------- */
  render() {
    this.composer.render();
  }

  setSize(width, height, pixelRatio) {
    this._width = width;
    this._height = height;
    if (pixelRatio !== undefined) {
      this._pixelRatio = pixelRatio;
      this.composer.setPixelRatio(pixelRatio);
    }
    this.composer.setSize(width, height);
    this._syncBloomSize();
  }

  /* ---------- Export PNG ---------- */
  exportPNG(filename = `render-${Date.now()}.png`) {
    this.composer.render();
    this.renderer.domElement.toBlob((blob) => {
      if (!blob) { console.error('Falha ao gerar o PNG.'); return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = filename;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  _syncBloomSize() {
    const scale = this.bloomSettings.resolutionScale * this._pixelRatio * 2;
    this.bloomPass.setSize(
      Math.max(2, Math.floor(this._width * scale)),
      Math.max(2, Math.floor(this._height * scale))
    );
  }

  dispose() {
    this.composer.renderTarget1?.dispose?.();
    this.composer.renderTarget2?.dispose?.();
    this.godRaysPass.dispose();
    this.bloomPass.dispose?.();
    this.outputPass.dispose?.();
  }
}
