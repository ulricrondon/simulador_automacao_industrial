# Simulador Industrial — editor 3D

Editor no estilo Tinkercad para automação: monte componentes numa bancada 3D, ligue-os ao CLP, programe em Ladder e simule.

```powershell
npm install
npm run dev      # http://localhost:5173
npm test
```

## Como usar
- **Projetos**: abre a biblioteca de projetos prontos (os 7 projetos da folha de atividades: esteira, reservatório, temperatura, vazão, elevador, velocidade de motor e semáforo) ou um projeto em branco.
- **Componentes** (esquerda): arraste para a bancada ou clique para adicionar. Sensores, bombas, válvulas e alimentadores atuam no equipamento mais próximo.
- **Componente** (direita): propriedades e ligação de cada porta a um borne do CLP (I0–I7, Q0–Q7, AI0–AI1).
- **Programa Ladder**: degraus com contatos NA/NF, ramos em paralelo, bobina, temporizador TON, contador CTU, comparação de contagem e comparação analógica com valor fixo ou entre entradas (ex.: AI0 < 58 °C, AI0 < AI1 − 20).
- **Iniciar simulação**: clique nos botões e chaves da bancada; o Ladder acende os caminhos que conduzem e o diagrama temporal mostra os sinais.
- **Salvar / Abrir**: arquivos `.simind` (JSON). O projeto aberto também é guardado automaticamente no navegador.
- Atalhos: `R` gira, `Delete` exclui, `Ctrl+D` duplica, `Ctrl+Z`/`Ctrl+Y` desfaz/refaz, `Ctrl+S` salva.

## Estrutura
| Pasta | Conteúdo |
|---|---|
| `src/engine/` | Lógica Ladder (4 estados, TON, CTU, comparadores) portada do `sim_core` C++ e validada contra o teste de referência |
| `src/sim/engine.ts` | Simulação por componentes: operador → varredura do CLP → atuadores e física → sensores, passo fixo de 20 ms |
| `src/model/` | Formato do projeto, catálogo de componentes, projetos prontos e leitura/gravação `.simind` |
| `src/three/` | Bancada 3D e modelos dos componentes |
| `src/ui/` | Biblioteca, propriedades e ligações, editor Ladder, galeria e diagrama de sinais |
