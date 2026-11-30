# Como adicionar um componente

Um componente aparece em seis lugares. Siga a ordem abaixo e rode `npm test` no fim.

| # | Arquivo | O que fazer |
|---|---|---|
| 1 | `src/model/catalog.ts` | Entrada no `CATALOG`: `type`, nome, prefixo da identificação (ex.: `CL`), categoria, descrição para o usuário, **portas** (`dir` `in`/`out`, `kind` `digital`/`analog`, `unit` e `range` se analógica), **propriedades** e `footprint`. |
| 2 | `src/sim/engine.ts` | Estado no construtor (um `Map` por tipo), comportamento no passo 3 de `step()` (atuadores e física) e valores das portas de saída em `publishSensors()` (passo 4). Se o componente atua no equipamento mais próximo, inclua o tipo em `bindTargets()`. |
| 3 | `src/three/views.tsx` | Componente React que desenha a peça com os materiais de `materials.ts` e lê o estado com `sim()` dentro de `useFrame` (nunca crie animação independente da simulação). Registre em `VIEWS`. |
| 4 | `src/three/anchors.ts` | Ponto onde o fio entra no componente (`localAnchor`). |
| 5 | `src/ui/icons.tsx` | Ícone 40×40 para a biblioteca. |
| 6 | `src/three/Workspace.tsx` | Texto do rótulo durante a simulação (`Label`) e altura do rótulo. |

Opcional:
- `src/model/check.ts`: portas que podem ficar sem ligação (`OPTIONAL`).
- `src/model/projects.ts`: um projeto pronto que use o componente.
- `src/sim/engine.test.ts`: um teste que simula o projeto e confere o resultado.

## Regras da simulação

- Passo fixo de 20 ms e ordem fixa de fases: operador → varredura do CLP → atuadores e física → sensores. Sensores publicam depois da física e o CLP só os vê na varredura seguinte.
- Sem relógio de parede e sem números aleatórios: a mesma entrada sempre produz a mesma saída (há um teste de determinismo).
- Unidades: metros, segundos, litros, °C, rpm. Portas analógicas usam a unidade de engenharia, não 0–1.
