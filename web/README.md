# Simulador Industrial — editor 3D

Editor no estilo Tinkercad para automação: monte componentes numa bancada 3D, ligue-os ao CLP, programe em Ladder e simule. Funciona offline (fontes e bibliotecas embutidas).

```powershell
npm install
npm run dev      # http://localhost:5173
npm test
```

## Como usar
- **Projetos**: biblioteca com 11 projetos prontos (os 7 da folha de atividades, paletização robotizada, cobot por pontos, separação por cor e material, sequência pneumática A+ B+ B− A−) ou um projeto em branco. Na primeira abertura, um tour rápido apresenta a interface (botão **Ajuda** para rever).
- **Componentes** (esquerda): arraste para a bancada ou clique para adicionar. Sensores, cilindros, bombas e válvulas atuam no equipamento mais próximo.
- **Ligar fios** (`W`): clique numa porta do equipamento e depois no borne do CLP. Também dá para ligar pelas listas na aba **Componente**.
- **Projeto**: verificação automática (portas sem ligação, entradas lidas sem dispositivo, pontos do robô fora do alcance…), com clique para ir até o problema; lista de componentes acessível por teclado.
- **Programa Ladder**: contatos NA/NF, ramos em paralelo, bobina, SET/RESET, TON, TOF, TP, CTU, CTD, comparação de contagem e comparação analógica (valor fixo ou entre entradas). Passar o mouse num contato destaca o equipamento na bancada, e vice-versa.
- **Simulação**: opere pelos botões, chaves, emergência e IHM da bancada. Pause e avance **+1 varredura**; **force** entradas em 0 ou 1 na aba Projeto. No diagrama temporal, clique para marcar os cursores A e B e medir Δt.
- **Relatório**: documento para impressão/PDF com montagem, mapa de E/S, Ladder, programa do robô, diagrama temporal e verificação.
- **Exibir**: rótulos, ambiente de fábrica e tamanho do texto. Vistas da câmera: Enquadrar, Frente, Topo, Isométrica e Foco.
- Atalhos: setas movem a peça (Shift = 1 cm), `R` gira, `Delete` exclui, `Ctrl+D` duplica, `Ctrl+Z`/`Ctrl+Y`, `Ctrl+S`, `W` fios, `Esc` cancela.

## Estrutura
| Pasta | Conteúdo |
|---|---|
| `src/engine/` | Lógica Ladder (4 estados, TON/TOF/TP, CTU/CTD, SET/RESET, comparadores), validada contra o teste de referência do `sim_core` C++ |
| `src/sim/` | Simulação por componentes (passo fixo de 20 ms), robôs e cobot, caixas soltas com gravidade |
| `src/model/` | Formato `.simind`, catálogo, projetos prontos, verificação do projeto |
| `src/three/` | Bancada 3D, modelos, modo de ligação de fios |
| `src/ui/` | Painéis, editor Ladder, pendant do cobot, diagrama de sinais, relatório, tour |
| `docs/adicionar-componente.md` | Passo a passo para criar um componente novo |

O GitHub Actions (`.github/workflows/web.yml`) roda checagem de tipos, testes e build a cada envio que mexe em `web/`.
