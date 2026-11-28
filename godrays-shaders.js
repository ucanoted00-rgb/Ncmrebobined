// godrays-shaders.js — shaders do God Rays volumétrico.
// Este módulo NÃO importa o Three.js: assim os mesmos shaders podem ser compilados em
// testes de GPU (tests/gpu) sem carregar a biblioteca.
//
// Modelo (ray marching no espaço 3D do mundo):
//   1. cada pixel reconstrói o raio da câmera e é limitado pela profundidade da cena;
//   2. o trecho do raio dentro do volume da luz é calculado ANALITICAMENTE
//      (esfera de alcance ∩ cone do holofote, ou caixa do shadow map da direcional),
//      então todas as amostras caem onde há luz — nada é gasto no escuro;
//   3. em cada amostra consulta-se o shadow map da luz: geometria que projeta sombra
//      interrompe o feixe;
//   4. integra-se espalhamento (fase Henyey–Greenstein) com transmitância Beer–Lambert.
// O volume é calculado em meia resolução e reamostrado na composição com um filtro
// sensível à profundidade (evita halos nas silhuetas dos objetos).

export const GOD_RAYS_VERTEX_SHADER = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Geometria dos raios. Convenção: retorno vec2(entrada, saída); se entrada > saída, não há interseção.
export const GLSL_RAY_GEOMETRY = /* glsl */`
  const float RAY_INF = 1.0e9;
  const vec2 RAY_MISS = vec2(1.0, 0.0);

  // Raio (rd normalizado) × esfera.
  vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float radius) {
    vec3 oc = ro - center;
    float b = dot(oc, rd);
    float disc = b * b - (dot(oc, oc) - radius * radius);
    if (disc <= 0.0) return RAY_MISS;
    float s = sqrt(disc);
    return vec2(-b - s, -b + s);
  }

  // Raio (rd normalizado) × cone infinito de meia-abertura acos(cosHalf), só a metade
  // à frente do vértice (apex) na direção axis (normalizada).
  // Resolve a desigualdade (p·axis)² ≥ cos²θ·|p|² com p = ro + t·rd - apex.
  vec2 intersectCone(vec3 ro, vec3 rd, vec3 apex, vec3 axis, float cosHalf) {
    vec3 w = ro - apex;
    float c2 = cosHalf * cosHalf;
    float rdA = dot(rd, axis);
    float wA = dot(w, axis);
    float a = rdA * rdA - c2;
    float b = rdA * wA - c2 * dot(rd, w);
    float c = wA * wA - c2 * dot(w, w);
    float lo = -RAY_INF;
    float hi = RAY_INF;

    // Metade correta do cone: (w + t·rd)·axis ≥ 0.
    if (abs(rdA) < 1.0e-6) {
      if (wA < 0.0) return RAY_MISS;
    } else {
      float ts = -wA / rdA;
      if (rdA > 0.0) lo = ts; else hi = ts;
    }

    // Dentro do cone: a·t² + 2b·t + c ≥ 0.
    if (abs(a) < 1.0e-5) {
      if (abs(b) < 1.0e-7) {
        if (c < 0.0) return RAY_MISS;
      } else {
        float tz = -c / (2.0 * b);
        if (b > 0.0) lo = max(lo, tz); else hi = min(hi, tz);
      }
    } else {
      float disc = b * b - a * c;
      if (a > 0.0) {
        // Raio mais "aberto" que o cone: só sai do cone se cruzar a superfície.
        if (disc > 0.0) {
          float sq = sqrt(disc);
          float t1 = (-b - sq) / a;
          float t2 = (-b + sq) / a;
          if (rdA > 0.0) lo = max(lo, t2); else hi = min(hi, t1);
        }
      } else {
        if (disc <= 0.0) return RAY_MISS;
        float sq = sqrt(disc);
        float t1 = (-b + sq) / a;
        float t2 = (-b - sq) / a;
        lo = max(lo, t1);
        hi = min(hi, t2);
      }
    }
    return vec2(lo, hi);
  }

  // Um eixo da interseção raio × caixa [0,1]³ (slab method).
  vec2 intersectSlab(float p, float d) {
    if (abs(d) < 1.0e-8) {
      return (p >= 0.0 && p <= 1.0) ? vec2(-RAY_INF, RAY_INF) : RAY_MISS;
    }
    float a = (0.0 - p) / d;
    float b = (1.0 - p) / d;
    return vec2(min(a, b), max(a, b));
  }
`;

// Endereçamento do depth buffer (resolução cheia) a partir de um texel do volume (meia resolução).
// O mesmo cálculo roda no passe do volume e na composição, então ambos leem o MESMO texel.
// Requer as uniforms uVolumeSize e uDepthSize declaradas antes.
export const GLSL_DEPTH_ADDRESSING = /* glsl */`
  vec2 depthUvForVolumeTexel(vec2 volumeIndex) {
    vec2 full = floor((volumeIndex + 0.5) * uDepthSize / uVolumeSize) + 0.5;
    return full / uDepthSize;
  }
`;

export const GOD_RAYS_VOLUME_FRAGMENT_SHADER = /* glsl */`
  #include <packing>

  uniform sampler2D tDepth;
  uniform sampler2D tShadowMap;
  uniform mat4 uInverseProjectionMatrix;
  uniform mat4 uCameraWorldMatrix;
  uniform mat4 uLightMatrix;
  uniform vec3 uCameraPosition;
  uniform vec3 uLightPosition;
  uniform vec3 uLightDirection;
  uniform vec3 uVolumeColor;
  uniform vec2 uShadowTexelSize;
  uniform vec2 uVolumeSize;
  uniform vec2 uDepthSize;
  uniform float uIntensity;
  uniform float uDensity;
  uniform float uAnisotropy;
  uniform float uExtinction;
  uniform float uMaxDistance;
  uniform float uLightRange;
  uniform float uLightGain;
  uniform float uSpotCosOuter;
  uniform float uSpotCosInner;
  uniform float uShadowBias;
  uniform float uShadowRadius;
  uniform float uGroundY;
  uniform float uGroundClip;
  uniform float uScatterScale;
  uniform int uSamples;
  uniform int uLightType; // 0 = holofote, 1 = direcional
  uniform int uHasDepth;
  uniform int uHasShadow;
  varying vec2 vUv;

  ${GLSL_RAY_GEOMETRY}
  ${GLSL_DEPTH_ADDRESSING}

  float shadowTap(vec2 uv, float compareZ) {
    // unpackRGBAToDepth vem do chunk <packing> do próprio Three.js: usa exatamente o
    // mesmo formato com que o Three grava o shadow map (RGBADepthPacking).
    return step(compareZ, unpackRGBAToDepth(texture2D(tShadowMap, uv)));
  }

  // 1 = iluminado, 0 = em sombra. Mesma comparação que o Three usa nos materiais.
  float sampleLightShadow(vec3 worldPosition) {
    if (uHasShadow == 0) return 1.0;
    vec4 sp = uLightMatrix * vec4(worldPosition, 1.0);
    if (sp.w <= 0.0) return 0.0;
    vec3 c = sp.xyz / sp.w;
    if (c.x <= 0.0 || c.x >= 1.0 || c.y <= 0.0 || c.y >= 1.0 || c.z >= 1.0) return 0.0;
    if (c.z <= 0.0) return 1.0;
    float z = c.z + uShadowBias;
    vec2 o = uShadowTexelSize * uShadowRadius;
    float lit = shadowTap(c.xy + o * vec2(-0.5, -0.5), z)
              + shadowTap(c.xy + o * vec2( 0.5, -0.5), z)
              + shadowTap(c.xy + o * vec2(-0.5,  0.5), z)
              + shadowTap(c.xy + o * vec2( 0.5,  0.5), z);
    return lit * 0.25;
  }

  // Henyey–Greenstein normalizada para que g = 0 (isotrópico) valha 1.
  // cosTheta = cosseno entre a direção de propagação da luz e a direção até a câmera.
  float phaseHG(float cosTheta, float g) {
    float gg = g * g;
    float denom = max(1.0 + gg - 2.0 * g * cosTheta, 0.001);
    return min((1.0 - gg) / (denom * sqrt(denom)), 16.0);
  }

  // Ruído de gradiente entrelaçado (Jimenez): quebra o "banding" do ray marching
  // com um padrão bem menos granulado que ruído branco.
  float interleavedGradientNoise(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  void main() {
    vec2 volumeIndex = floor(gl_FragCoord.xy);
    vec2 ndc = vUv * 2.0 - 1.0;

    // Raio da câmera deste pixel.
    vec4 farView = uInverseProjectionMatrix * vec4(ndc, 1.0, 1.0);
    vec3 rd = normalize(mat3(uCameraWorldMatrix) * normalize(farView.xyz / farView.w));
    vec3 ro = uCameraPosition;

    // Comprimento máximo do raio: superfície visível (depth buffer) ou o limite da cena.
    float rayLimit = uMaxDistance;
    if (uHasDepth == 1) {
      float d = texture2D(tDepth, depthUvForVolumeTexel(volumeIndex)).r;
      if (d < 1.0) {
        vec4 vp = uInverseProjectionMatrix * vec4(ndc, d * 2.0 - 1.0, 1.0);
        rayLimit = min(length(vp.xyz / vp.w), uMaxDistance);
      }
    }
    float tStart = 0.0;
    float tEnd = rayLimit;

    // Trecho do raio que realmente passa pelo volume da luz.
    if (uLightType == 0) {
      vec2 sph = intersectSphere(ro, rd, uLightPosition, uLightRange);
      tStart = max(tStart, sph.x);
      tEnd = min(tEnd, sph.y);
      if (tEnd > tStart) {
        // O cone é resolvido a partir da entrada na esfera: números pequenos, sem perda de precisão.
        vec2 cone = intersectCone(ro + rd * tStart, rd, uLightPosition, uLightDirection, uSpotCosOuter);
        tEnd = min(tEnd, tStart + cone.y);
        tStart = tStart + max(cone.x, 0.0);
      }
    } else if (uHasShadow == 1) {
      // Direcional: só existe luz dentro da caixa do shadow map (espaço [0,1]³, afim).
      vec3 p0 = (uLightMatrix * vec4(ro, 1.0)).xyz;
      vec3 dl = (uLightMatrix * vec4(ro + rd, 1.0)).xyz - p0;
      vec2 sx = intersectSlab(p0.x, dl.x);
      vec2 sy = intersectSlab(p0.y, dl.y);
      vec2 sz = intersectSlab(p0.z, dl.z);
      tStart = max(tStart, max(sx.x, max(sy.x, sz.x)));
      tEnd = min(tEnd, min(sx.y, min(sy.y, sz.y)));
    }

    // O grid funciona como chão: os raios terminam nele quando a câmera está acima.
    if (uGroundClip > 0.5 && ro.y > uGroundY && rd.y < 0.0) {
      tEnd = min(tEnd, (ro.y - uGroundY) / -rd.y);
    }

    float len = tEnd - tStart;
    if (len <= 0.001) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    float stepLength = len / float(uSamples);
    float jitter = interleavedGradientNoise(gl_FragCoord.xy);
    float g = clamp(uAnisotropy, -0.2, 0.9);
    float directionalPhase = phaseHG(dot(-rd, uLightDirection), g);

    // A luz direcional preenche um volume enorme (a caixa do shadow map): sem reduzir a densidade
    // o ar viraria uma névoa uniforme. O fator mantém só um véu leve, onde as sombras criam os raios.
    float density = uDensity * (uLightType == 0 ? 1.0 : 0.035);

    float transmittance = 1.0;
    float radiance = 0.0;

    for (int i = 0; i < 64; i++) {
      if (i >= uSamples || transmittance < 0.01) break;
      float t = tStart + (float(i) + jitter) * stepLength;
      vec3 p = ro + rd * t;

      float beam = 1.0;
      float attenuation = 1.0;
      float phase = directionalPhase;

      if (uLightType == 0) {
        vec3 fromLight = p - uLightPosition;
        float dist = length(fromLight);
        if (dist < 0.05 || dist >= uLightRange) continue;
        vec3 wi = fromLight / dist;
        beam = smoothstep(uSpotCosOuter, max(uSpotCosInner, uSpotCosOuter + 0.0001), dot(wi, uLightDirection));
        if (beam <= 0.0) continue;
        float q = dist / uLightRange;
        q *= q; q *= q;
        float rangeFade = clamp(1.0 - q, 0.0, 1.0);
        attenuation = rangeFade * rangeFade / (1.0 + dist * dist * 0.03);
        phase = phaseHG(dot(-rd, wi), g);
      }

      float visibility = sampleLightShadow(p);
      if (visibility <= 0.0) continue;

      // σs: espalhamento só onde há luz. σt: extinção sentida pelo observador.
      float sigmaS = density * beam * visibility;
      float x = sigmaS * uExtinction * stepLength;
      float segmentT = exp(-x);
      // ∫ σs·e^(−σt·s) ds sobre o passo (com limite estável quando σt → 0).
      float integral = (x < 1.0e-4) ? (1.0 - 0.5 * x) : ((1.0 - segmentT) / x);
      radiance += transmittance * sigmaS * stepLength * integral * attenuation * phase * uLightGain;
      transmittance *= segmentT;
    }

    // RGB = radiância espalhada; A = transmitância restante.
    gl_FragColor = vec4(uVolumeColor * (radiance * uIntensity * uScatterScale), transmittance);
  }
`;

export const GOD_RAYS_COMPOSITE_FRAGMENT_SHADER = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform sampler2D tVolume;
  uniform sampler2D tDepth;
  uniform vec2 uVolumeSize;
  uniform vec2 uDepthSize;
  uniform float uNear;
  uniform float uFar;
  uniform int uHasDepth;
  varying vec2 vUv;

  ${GLSL_DEPTH_ADDRESSING}

  float linearDepth(float d) {
    float z = d * 2.0 - 1.0;
    return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
  }

  void main() {
    vec4 sceneColor = texture2D(tDiffuse, vUv);
    vec4 volume;

    if (uHasDepth == 1) {
      // Reamostragem bilateral: o volume está em meia resolução; cada um dos 4 texels vizinhos
      // pesa pela proximidade E pela semelhança de profundidade com o pixel final.
      float zFull = linearDepth(texture2D(tDepth, vUv).r);
      vec2 p = vUv * uVolumeSize - 0.5;
      vec2 base = floor(p);
      vec2 f = p - base;
      vec4 sum = vec4(0.0);
      float wsum = 0.0;
      for (int j = 0; j < 2; j++) {
        for (int i = 0; i < 2; i++) {
          vec2 idx = clamp(base + vec2(float(i), float(j)), vec2(0.0), uVolumeSize - 1.0);
          float bw = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
          float zLow = linearDepth(texture2D(tDepth, depthUvForVolumeTexel(idx)).r);
          float dz = abs(zLow - zFull) / max(zFull, 0.05);
          float w = bw / (0.002 + dz * 40.0);
          sum += texture2D(tVolume, (idx + 0.5) / uVolumeSize) * w;
          wsum += w;
        }
      }
      volume = sum / max(wsum, 1.0e-6);
    } else {
      volume = texture2D(tVolume, vUv);
    }

    // Atenua a cena pelo meio e soma a luz espalhada em direção à câmera.
    gl_FragColor = vec4(sceneColor.rgb * volume.a + volume.rgb, sceneColor.a);
  }
`;
