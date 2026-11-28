# Editor 3D — luzes, esqueleto e God Rays volumétricos

## Interface

- O painel **Objetos** é compacto (164 px), tem altura limitada à tela e rolagem vertical própria para acessar as categorias.
- O painel de propriedades das luzes é compacto (210 px), arrastável pelo cabeçalho e com rolagem interna nos controles.
- Em telas pequenas, os painéis se adaptam para não ficarem sobrepostos.

## Luzes e esqueletos

- Cinco tipos de luz: pontual, holofote, direcional, ambiente e hemisférica.
- Cada luz abre propriedades próprias de cor, intensidade, posição e atributos específicos do tipo.
- Os helpers de luz são modelos 3D sólidos e sombreados, um por tipo (lâmpada de vidro, refletor de palco com feixe no ângulo real, sol com seta de direção, redoma com satélites, globo céu/chão). As partes luminosas seguem a cor da luz; o contorno de seleção é laranja. Tamanho constante na tela, selecionáveis e fora da exportação.
- Os ossos dos modelos aparecem como esferas instanciadas nas articulações, reduzindo draw calls.

## God Rays volumétricos

Ficam no painel da luz selecionada, para **Holofote** e **Luz direcional** (pontual, ambiente e hemisférica não têm God Rays).

Ray marching 3D no espaço do mundo (`godrays-shaders.js` + `GodRaysPass` em `postprocess.js`):

1. **Depth pass próprio**: a profundidade é renderizada num target criado já com `DepthTexture`, só enquanto o efeito está ligado. (A versão anterior anexava a depth texture aos buffers do composer depois de eles já terem sido usados; no Three r160 isso não anexa nada, e o shader lia profundidade vazia.) Grid, gizmo, contornos e vidros não bloqueiam os raios.
2. **Trecho exato do raio**: interseção analítica com o cone do holofote (ou com a caixa do shadow map, na direcional). Todas as amostras caem onde há luz.
3. **Sombra real**: cada amostra consulta o shadow map da luz, desempacotado com `#include <packing>` do próprio Three (mesmo formato do shadow map).
4. **Integração física**: espalhamento Henyey–Greenstein + transmitância Beer–Lambert; a cena é atenuada pelo meio e a luz espalhada é somada.
5. **Meia resolução + reamostragem bilateral** por profundidade (sem halos nas silhuetas) e ruído de gradiente entrelaçado contra banding.
6. **Chão**: os raios terminam no grid (y = 0) quando a câmera está acima dele (`CONFIG.godRays.clipAtGround`).

Só uma fonte volumétrica ativa por vez gera shadow map. Controles: ativar, intensidade (2.8), densidade (0.18), espalhamento frontal (0.28), cor e qualidade (12/24/40 amostras). A luz direcional usa densidade reduzida internamente (o volume dela é enorme).

Limitações: depende do shadow map RGBA do Three r160 (em versões novas, que usam depth texture, o efeito segue funcionando, mas sem oclusão, com aviso no console); na direcional as sombras no ar são mais grosseiras que no holofote.

## Executar

Abra esta pasta em um servidor HTTP local. Por exemplo:

```bash
python -m http.server 8000
```

Depois acesse `http://localhost:8000`. O projeto carrega Three.js 0.160.0 pela CDN definida no `index.html`, então precisa de conexão com a internet na primeira execução e de navegador compatível com WebGL 2.

## Rodar os testes

```bash
node tests/run.mjs        # 41 testes (lógica, UI, ciclo de vida) com mocks do Three
node tests/gpu/run-gpu.mjs # opcional: compila e roda os shaders reais em WebGL2 (precisa de playwright)
```

O teste de GPU grava capturas em `tests/gpu/out/` e valida a interseção raio×cone contra força bruta. Ele não usa o Three.js: a conferência final no navegador, com a sua GPU, continua sendo necessária.

## Referências técnicas

- NVIDIA, *GPU Gems 3 — Volumetric Light Scattering as a Post-Process*: https://developer.nvidia.com/gpugems/gpugems3/part-ii-light-and-shadows/chapter-13-volumetric-light-scattering-post-process
- Three.js, *Shadows*: https://threejs.org/manual/#en/shadows
- Henyey–Greenstein e Beer–Lambert: integração de espalhamento em meios participantes (ray marching volumétrico)
- Three.js r160, implementação de shadow maps: https://github.com/mrdoob/three.js/blob/r160/src/renderers/webgl/WebGLShadowMap.js
