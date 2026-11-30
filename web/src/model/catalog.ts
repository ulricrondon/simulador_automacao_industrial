import { PropValue } from './types';

export type PortDir = 'in' | 'out';
export type SignalKind = 'digital' | 'analog';
export interface PortDef { id: string; label: string; dir: PortDir; kind: SignalKind; unit?: string; range?: [number, number] }
export interface PropDef {
  key: string;
  label: string;
  type: 'number' | 'select' | 'boolean' | 'text';
  min?: number; max?: number; step?: number; unit?: string;
  options?: { value: string; label: string }[];
  help?: string;
}
export type Category = 'Controle' | 'Sinalização' | 'Movimento' | 'Robótica' | 'Sensores' | 'Fluidos' | 'Térmica';
export interface CompDef {
  type: string;
  name: string;
  prefix: string;
  category: Category;
  description: string;
  ports: PortDef[];
  props: PropDef[];
  defaults: Record<string, PropValue>;
  /** how the operator touches it during simulation */
  interaction?: 'momentary' | 'toggle';
  /** footprint used for the selection marker, metres */
  footprint: [number, number];
}

const plcPorts: PortDef[] = [
  ...Array.from({ length: 8 }, (_, i): PortDef => ({ id: `I${i}`, label: `Entrada I${i}`, dir: 'in', kind: 'digital' })),
  ...Array.from({ length: 8 }, (_, i): PortDef => ({ id: `Q${i}`, label: `Saída Q${i}`, dir: 'out', kind: 'digital' })),
  { id: 'AI0', label: 'Entrada analógica AI0', dir: 'in', kind: 'analog' },
  { id: 'AI1', label: 'Entrada analógica AI1', dir: 'in', kind: 'analog' },
];

const lampColors = [
  { value: 'green', label: 'Verde' }, { value: 'red', label: 'Vermelho' },
  { value: 'yellow', label: 'Amarelo' }, { value: 'blue', label: 'Azul' }, { value: 'white', label: 'Branco' },
];

export const CATALOG: CompDef[] = [
  {
    type: 'plc', name: 'CLP compacto', prefix: 'CLP', category: 'Controle',
    description: 'Controlador lógico programável com 8 entradas, 8 saídas digitais e 2 entradas analógicas. Executa o programa Ladder do projeto.',
    ports: plcPorts, props: [], defaults: {}, footprint: [0.7, 0.4],
  },
  {
    type: 'pushbutton', name: 'Botão pulsador', prefix: 'B', category: 'Controle', interaction: 'momentary',
    description: 'Fica acionado só enquanto você mantém pressionado. Use para comandos de partida e parada.',
    ports: [{ id: 'out', label: 'Contato', dir: 'out', kind: 'digital' }],
    props: [
      { key: 'color', label: 'Cor', type: 'select', options: [{ value: 'green', label: 'Verde' }, { value: 'red', label: 'Vermelho' }, { value: 'yellow', label: 'Amarelo' }, { value: 'blue', label: 'Azul' }] },
      { key: 'contact', label: 'Contato', type: 'select', options: [{ value: 'NA', label: 'Normalmente aberto (NA)' }, { value: 'NF', label: 'Normalmente fechado (NF)' }], help: 'NF envia sinal quando NÃO está pressionado, comum em botões de parada.' },
    ],
    defaults: { color: 'green', contact: 'NA' }, footprint: [0.22, 0.22],
  },
  {
    type: 'selector', name: 'Chave seletora', prefix: 'S', category: 'Controle', interaction: 'toggle',
    description: 'Mantém a posição: um clique liga, outro desliga. Útil para modo automático/manual.',
    ports: [{ id: 'out', label: 'Contato', dir: 'out', kind: 'digital' }],
    props: [], defaults: {}, footprint: [0.22, 0.22],
  },
  {
    type: 'lamp', name: 'Sinalizador luminoso', prefix: 'H', category: 'Sinalização',
    description: 'Acende quando recebe sinal de uma saída do CLP.',
    ports: [{ id: 'in', label: 'Alimentação', dir: 'in', kind: 'digital' }],
    props: [{ key: 'color', label: 'Cor', type: 'select', options: lampColors }],
    defaults: { color: 'green' }, footprint: [0.2, 0.2],
  },
  {
    type: 'traffic', name: 'Semáforo veicular', prefix: 'SV', category: 'Sinalização',
    description: 'Três focos: vermelho, amarelo e verde, cada um ligado a uma saída do CLP.',
    ports: [
      { id: 'red', label: 'Foco vermelho', dir: 'in', kind: 'digital' },
      { id: 'yellow', label: 'Foco amarelo', dir: 'in', kind: 'digital' },
      { id: 'green', label: 'Foco verde', dir: 'in', kind: 'digital' },
    ],
    props: [], defaults: {}, footprint: [0.4, 0.4],
  },
  {
    type: 'pedlight', name: 'Semáforo de pedestres', prefix: 'SP', category: 'Sinalização',
    description: 'Dois focos: vermelho (pare) e verde (atravesse).',
    ports: [
      { id: 'red', label: 'Foco vermelho', dir: 'in', kind: 'digital' },
      { id: 'green', label: 'Foco verde', dir: 'in', kind: 'digital' },
    ],
    props: [], defaults: {}, footprint: [0.35, 0.35],
  },
  {
    type: 'conveyor', name: 'Esteira transportadora', prefix: 'M', category: 'Movimento',
    description: 'Esteira com motor elétrico. Gira quando o motor recebe sinal e leva as caixas até o fim.',
    ports: [{ id: 'motor', label: 'Motor', dir: 'in', kind: 'digital' }],
    props: [
      { key: 'length', label: 'Comprimento', type: 'number', min: 1, max: 6, step: 0.5, unit: 'm' },
      { key: 'speed', label: 'Velocidade', type: 'number', min: 0.05, max: 1, step: 0.05, unit: 'm/s' },
    ],
    defaults: { length: 3, speed: 0.3 }, footprint: [3, 0.8],
  },
  {
    type: 'feeder', name: 'Alimentador de caixas', prefix: 'AL', category: 'Movimento',
    description: 'Coloque sobre uma esteira. Solta uma caixa a cada intervalo enquanto a esteira anda.',
    ports: [],
    props: [
      { key: 'interval', label: 'Intervalo entre caixas', type: 'number', min: 1, max: 20, step: 0.5, unit: 's' },
      { key: 'mix', label: 'Caixas', type: 'select', options: [{ value: 'parda', label: 'Só caixas pardas' }, { value: 'mista', label: 'Mistura: pardas, azuis e metálicas' }], help: 'A mistura segue sempre a mesma sequência, para o teste ser repetível.' },
    ],
    defaults: { interval: 4, mix: 'parda' }, footprint: [0.5, 0.6],
  },
  {
    type: 'photo', name: 'Sensor fotoelétrico', prefix: 'SF', category: 'Sensores',
    description: 'Coloque ao lado de uma esteira. Envia sinal enquanto uma caixa interrompe o feixe.',
    ports: [{ id: 'out', label: 'Saída do sensor', dir: 'out', kind: 'digital' }],
    props: [], defaults: {}, footprint: [0.2, 0.2],
  },
  {
    type: 'colorsensor', name: 'Sensor de cor', prefix: 'SC', category: 'Sensores',
    description: 'Coloque ao lado de uma esteira. Envia sinal só quando passa uma caixa da cor escolhida.',
    ports: [{ id: 'out', label: 'Saída do sensor', dir: 'out', kind: 'digital' }],
    props: [{ key: 'color', label: 'Cor detectada', type: 'select', options: [{ value: 'azul', label: 'Azul' }, { value: 'parda', label: 'Parda (papelão)' }] }],
    defaults: { color: 'azul' }, footprint: [0.2, 0.2],
  },
  {
    type: 'inductive', name: 'Sensor indutivo', prefix: 'SI', category: 'Sensores',
    description: 'Coloque ao lado de uma esteira. Detecta apenas peças metálicas; ignora papelão e plástico.',
    ports: [{ id: 'out', label: 'Saída do sensor', dir: 'out', kind: 'digital' }],
    props: [], defaults: {}, footprint: [0.2, 0.2],
  },
  {
    type: 'cylinder', name: 'Cilindro pneumático', prefix: 'CL', category: 'Movimento',
    description: 'Cilindro de dupla ação com válvula 5/2 e sensores de fim de curso. Ao lado de uma esteira, a haste empurra para fora a caixa que estiver na frente.',
    ports: [
      { id: 'extend', label: 'Solenoide Y1 (avançar)', dir: 'in', kind: 'digital' },
      { id: 'retract', label: 'Solenoide Y2 (recuar)', dir: 'in', kind: 'digital' },
      { id: 'endRet', label: 'Sensor recuado', dir: 'out', kind: 'digital' },
      { id: 'endExt', label: 'Sensor avançado', dir: 'out', kind: 'digital' },
    ],
    props: [
      { key: 'valve', label: 'Válvula 5/2', type: 'select', options: [{ value: 'mono', label: 'Simples solenoide com mola' }, { value: 'bi', label: 'Duplo solenoide (memória)' }], help: 'Com mola, o cilindro avança só enquanto Y1 está ligado. Com duplo solenoide, um pulso em Y1 avança e um pulso em Y2 recua.' },
      { key: 'time', label: 'Tempo de curso', type: 'number', min: 0.1, max: 5, step: 0.1, unit: 's' },
    ],
    defaults: { valve: 'mono', time: 0.4 }, footprint: [0.5, 0.25],
  },
  {
    type: 'estop', name: 'Botão de emergência', prefix: 'EM', category: 'Controle', interaction: 'toggle',
    description: 'Cogumelo vermelho com trava. Contato NF: o sinal está presente enquanto o botão NÃO está acionado, assim um fio rompido também para a máquina. Clique de novo para destravar.',
    ports: [{ id: 'out', label: 'Contato NF', dir: 'out', kind: 'digital' }],
    props: [], defaults: {}, footprint: [0.22, 0.22],
  },
  {
    type: 'hmi', name: 'IHM (painel de operação)', prefix: 'IHM', category: 'Controle', interaction: 'momentary',
    description: 'Tela de operação com 4 botões e 4 indicadores, que você nomeia nas propriedades. Na simulação, clique nos botões da tela.',
    ports: [
      ...[1, 2, 3, 4].map((n): PortDef => ({ id: `b${n}`, label: `Botão ${n}`, dir: 'out', kind: 'digital' })),
      ...[1, 2, 3, 4].map((n): PortDef => ({ id: `l${n}`, label: `Indicador ${n}`, dir: 'in', kind: 'digital' })),
    ],
    props: [
      ...[1, 2, 3, 4].map((n): PropDef => ({ key: `b${n}`, label: `Texto do botão ${n}`, type: 'text' })),
      ...[1, 2, 3, 4].map((n): PropDef => ({ key: `l${n}`, label: `Texto do indicador ${n}`, type: 'text' })),
    ],
    defaults: { b1: 'Partida', b2: 'Parada', b3: 'Botão 3', b4: 'Botão 4', l1: 'Em operação', l2: 'Indicador 2', l3: 'Indicador 3', l4: 'Indicador 4' },
    footprint: [0.5, 0.35],
  },
  {
    type: 'tank', name: 'Reservatório', prefix: 'R', category: 'Fluidos',
    description: 'Tanque de água. O consumo representa a água usada continuamente pela instalação.',
    ports: [],
    props: [
      { key: 'capacity', label: 'Capacidade', type: 'number', min: 100, max: 5000, step: 100, unit: 'L' },
      { key: 'initial', label: 'Nível inicial', type: 'number', min: 0, max: 100, step: 5, unit: '%' },
      { key: 'consumption', label: 'Consumo', type: 'number', min: 0, max: 200, step: 5, unit: 'L/min' },
      { key: 'temp0', label: 'Temperatura inicial', type: 'number', min: 5, max: 95, step: 1, unit: '°C' },
    ],
    defaults: { capacity: 1000, initial: 20, consumption: 30, temp0: 25 }, footprint: [1.3, 1.3],
  },
  {
    type: 'pump', name: 'Motobomba', prefix: 'P', category: 'Fluidos',
    description: 'Coloque perto de um reservatório. Bombeia água para dentro dele enquanto recebe sinal. Com uma válvula de controle na linha, a vazão acompanha a abertura da válvula.',
    ports: [{ id: 'in', label: 'Motor da bomba', dir: 'in', kind: 'digital' }],
    props: [{ key: 'flow', label: 'Vazão máxima', type: 'number', min: 10, max: 500, step: 10, unit: 'L/min' }],
    defaults: { flow: 120 }, footprint: [0.6, 0.35],
  },
  {
    type: 'valve', name: 'Válvula solenoide', prefix: 'V', category: 'Fluidos',
    description: 'Coloque perto de um reservatório. Abre e drena água enquanto recebe sinal.',
    ports: [{ id: 'in', label: 'Bobina', dir: 'in', kind: 'digital' }],
    props: [{ key: 'flow', label: 'Vazão de saída', type: 'number', min: 10, max: 500, step: 10, unit: 'L/min' }],
    defaults: { flow: 80 }, footprint: [0.3, 0.3],
  },
  {
    type: 'level', name: 'Sensor de nível (boia)', prefix: 'LS', category: 'Sensores',
    description: 'Fixado na parede do reservatório mais próximo. Envia sinal quando a água alcança a altura de atuação.',
    ports: [{ id: 'out', label: 'Contato da boia', dir: 'out', kind: 'digital' }],
    props: [{ key: 'setpoint', label: 'Altura de atuação', type: 'number', min: 5, max: 95, step: 5, unit: '%' }],
    defaults: { setpoint: 80 }, footprint: [0.2, 0.2],
  },
  {
    type: 'transmitter', name: 'Transmissor de nível', prefix: 'LT', category: 'Sensores',
    description: 'Mede o nível do reservatório mais próximo de forma contínua (0 a 100%). Ligue a uma entrada analógica.',
    ports: [{ id: 'out', label: 'Sinal 4–20 mA', dir: 'out', kind: 'analog', unit: '%', range: [0, 100] }],
    props: [], defaults: {}, footprint: [0.2, 0.2],
  },
  {
    type: 'elevator', name: 'Elevador de dois andares', prefix: 'EL', category: 'Movimento',
    description: 'Torre com cabine, motor de elevação e sensores. Recebe os comandos subir e descer; informa em que andar a cabine está e se ela passou do limite (fim de curso). Se subir e descer chegarem juntos, o motor não se move.',
    ports: [
      { id: 'up', label: 'Motor sobe', dir: 'in', kind: 'digital' },
      { id: 'down', label: 'Motor desce', dir: 'in', kind: 'digital' },
      { id: 'floor1', label: 'Sensor do térreo', dir: 'out', kind: 'digital' },
      { id: 'floor2', label: 'Sensor do 2º andar', dir: 'out', kind: 'digital' },
      { id: 'limitBottom', label: 'Fim de curso inferior', dir: 'out', kind: 'digital' },
      { id: 'limitTop', label: 'Fim de curso superior', dir: 'out', kind: 'digital' },
    ],
    props: [
      { key: 'height', label: 'Altura entre andares', type: 'number', min: 1, max: 3, step: 0.1, unit: 'm' },
      { key: 'speed', label: 'Velocidade da cabine', type: 'number', min: 0.05, max: 1, step: 0.05, unit: 'm/s' },
    ],
    defaults: { height: 1.5, speed: 0.25 }, footprint: [1.0, 1.0],
  },
  {
    type: 'flowmeter', name: 'Sensor de vazão', prefix: 'FT', category: 'Sensores',
    description: 'Instalado na tubulação da bomba mais próxima. Envia a vazão em L/min (analógico) e um pulso a cada fração de litro (digital), como um hidrômetro.',
    ports: [
      { id: 'out', label: 'Vazão 4–20 mA', dir: 'out', kind: 'analog', unit: 'L/min', range: [0, 150] },
      { id: 'pulse', label: 'Saída de pulsos', dir: 'out', kind: 'digital' },
    ],
    props: [{ key: 'kfactor', label: 'Pulsos por litro', type: 'number', min: 0.5, max: 10, step: 0.5, unit: 'pulsos/L' }],
    defaults: { kfactor: 2 }, footprint: [0.5, 0.25],
  },
  {
    type: 'ctrlvalve', name: 'Válvula de controle motorizada', prefix: 'FV', category: 'Fluidos',
    description: 'Instalada na tubulação da bomba mais próxima. O CLP manda ABRIR ou FECHAR e o atuador move a válvula aos poucos; a vazão acompanha a abertura.',
    ports: [
      { id: 'open', label: 'Comando abrir', dir: 'in', kind: 'digital' },
      { id: 'close', label: 'Comando fechar', dir: 'in', kind: 'digital' },
      { id: 'position', label: 'Posição 4–20 mA', dir: 'out', kind: 'analog', unit: '%', range: [0, 100] },
    ],
    props: [
      { key: 'stroke', label: 'Tempo de curso (0 a 100%)', type: 'number', min: 5, max: 120, step: 5, unit: 's' },
      { key: 'initial', label: 'Abertura inicial', type: 'number', min: 0, max: 100, step: 5, unit: '%' },
    ],
    defaults: { stroke: 30, initial: 20 }, footprint: [0.5, 0.3],
  },
  {
    type: 'motor', name: 'Motor trifásico com encoder', prefix: 'M', category: 'Movimento',
    description: 'Motor de indução de 4 polos com volante de carga e encoder no eixo. Gira na frequência do inversor mais próximo (30 rpm por Hz, menos o escorregamento). O freio aplica carga e a rotação cai.',
    ports: [
      { id: 'rpm', label: 'Encoder (rotação)', dir: 'out', kind: 'analog', unit: 'rpm', range: [0, 2000] },
      { id: 'brake', label: 'Freio de carga', dir: 'in', kind: 'digital' },
    ],
    props: [], defaults: {}, footprint: [0.9, 0.4],
  },
  {
    type: 'vfd', name: 'Inversor de frequência', prefix: 'U', category: 'Controle',
    description: 'Alimenta o motor mais próximo. Com RUN ligado, os comandos ACELERAR e DESACELERAR sobem ou descem a frequência em rampa (potenciômetro eletrônico). Sem RUN, desacelera até parar.',
    ports: [
      { id: 'run', label: 'RUN (habilita)', dir: 'in', kind: 'digital' },
      { id: 'up', label: 'Acelerar', dir: 'in', kind: 'digital' },
      { id: 'down', label: 'Desacelerar', dir: 'in', kind: 'digital' },
      { id: 'freq', label: 'Frequência 4–20 mA', dir: 'out', kind: 'analog', unit: 'Hz', range: [0, 60] },
    ],
    props: [
      { key: 'ramp', label: 'Rampa', type: 'number', min: 0.5, max: 20, step: 0.5, unit: 'Hz/s' },
      { key: 'fmax', label: 'Frequência máxima', type: 'number', min: 10, max: 60, step: 5, unit: 'Hz' },
    ],
    defaults: { ramp: 3, fmax: 60 }, footprint: [0.4, 0.3],
  },
  {
    type: 'pot', name: 'Potenciômetro de referência', prefix: 'RP', category: 'Controle', interaction: 'toggle',
    description: 'Define a velocidade desejada (0 a 1800 rpm) numa entrada analógica. Durante a simulação, cada clique soma um passo; depois do máximo volta a zero.',
    ports: [{ id: 'out', label: 'Referência 4–20 mA', dir: 'out', kind: 'analog', unit: 'rpm', range: [0, 2000] }],
    props: [
      { key: 'initial', label: 'Valor inicial', type: 'number', min: 0, max: 1800, step: 50, unit: 'rpm' },
      { key: 'step', label: 'Passo por clique', type: 'number', min: 50, max: 900, step: 50, unit: 'rpm' },
    ],
    defaults: { initial: 900, step: 300 }, footprint: [0.22, 0.22],
  },
  {
    type: 'robot', name: 'Robô paletizador (4 eixos)', prefix: 'RB', category: 'Robótica',
    description: 'Braço articulado com garra a vácuo. Ao receber INICIAR, pega a caixa no fim da esteira mais próxima e a empilha no palete mais próximo, camada por camada. Avisa quando está pronto e quando depositou uma caixa.',
    ports: [
      { id: 'start', label: 'Iniciar ciclo', dir: 'in', kind: 'digital' },
      { id: 'newPallet', label: 'Palete trocado', dir: 'in', kind: 'digital' },
      { id: 'ready', label: 'Pronto (em repouso)', dir: 'out', kind: 'digital' },
      { id: 'placed', label: 'Caixa depositada (pulso)', dir: 'out', kind: 'digital' },
    ],
    props: [], defaults: {}, footprint: [0.8, 0.8],
  },
  {
    type: 'cobot', name: 'Robô colaborativo (programável)', prefix: 'CB', category: 'Robótica',
    description: 'Braço de 6 eixos com ventosa, sobre pedestal. Você ensina pontos movendo o braço com os botões do pendant e monta o programa: mover até um ponto, ligar ou desligar o vácuo, esperar e trocar sinais com o CLP. O programa roda quando INICIAR liga.',
    ports: [
      { id: 'start', label: 'INICIAR programa', dir: 'in', kind: 'digital' },
      { id: 'in1', label: 'Entrada IN1', dir: 'in', kind: 'digital' },
      { id: 'busy', label: 'Executando', dir: 'out', kind: 'digital' },
      { id: 'done', label: 'Programa concluído (pulso)', dir: 'out', kind: 'digital' },
      { id: 'out1', label: 'Saída OUT1', dir: 'out', kind: 'digital' },
    ],
    props: [], defaults: {}, footprint: [0.5, 0.5],
  },
  {
    type: 'table', name: 'Mesa de trabalho', prefix: 'MT', category: 'Robótica',
    description: 'Mesa de 1,2 × 0,8 m. Começa com até 4 caixas enfileiradas; um sinal em REPOR coloca as caixas de volta.',
    ports: [{ id: 'refill', label: 'Repor caixas', dir: 'in', kind: 'digital' }],
    props: [{ key: 'boxes', label: 'Caixas iniciais', type: 'number', min: 0, max: 4, step: 1, unit: 'caixas' }],
    defaults: { boxes: 4 }, footprint: [1.2, 0.8],
  },
  {
    type: 'pallet', name: 'Palete', prefix: 'PL', category: 'Robótica',
    description: 'Palete de madeira onde o robô mais próximo empilha as caixas, 4 por camada.',
    ports: [],
    props: [{ key: 'layers', label: 'Camadas', type: 'number', min: 1, max: 5, step: 1, unit: 'camadas', help: 'Cada camada recebe 4 caixas (2 × 2).' }],
    defaults: { layers: 3 }, footprint: [1.0, 0.8],
  },
  {
    type: 'fence', name: 'Cerca de proteção', prefix: 'CP', category: 'Robótica',
    description: 'Painel de tela com colunas amarelas para isolar a área de trabalho do robô.',
    ports: [],
    props: [{ key: 'length', label: 'Comprimento', type: 'number', min: 0.5, max: 6, step: 0.5, unit: 'm' }],
    defaults: { length: 2 }, footprint: [2, 0.1],
  },
  {
    type: 'pt100', name: 'Sensor de temperatura (PT100)', prefix: 'TT', category: 'Sensores',
    description: 'Coloque sobre um reservatório: a haste mergulha na água. O transmissor envia de 0 a 120 °C para uma entrada analógica. Como todo sensor real, responde com um pequeno atraso.',
    ports: [{ id: 'out', label: 'Sinal 4–20 mA', dir: 'out', kind: 'analog', unit: '°C', range: [0, 120] }],
    props: [], defaults: {}, footprint: [0.2, 0.2],
  },
  {
    type: 'heater', name: 'Resistência de aquecimento', prefix: 'E', category: 'Térmica',
    description: 'Resistência de imersão. Coloque sobre um reservatório: aquece a água enquanto recebe sinal do CLP.',
    ports: [{ id: 'in', label: 'Contator da resistência', dir: 'in', kind: 'digital' }],
    props: [{ key: 'power', label: 'Potência', type: 'number', min: 1, max: 30, step: 1, unit: 'kW' }],
    defaults: { power: 9 }, footprint: [0.25, 0.25],
  },
  {
    type: 'fan', name: 'Ventilador', prefix: 'VT', category: 'Térmica',
    description: 'Coloque voltado para um reservatório. Enquanto liga, a água troca calor com o ar muito mais rápido.',
    ports: [{ id: 'in', label: 'Motor do ventilador', dir: 'in', kind: 'digital' }],
    props: [{ key: 'cooling', label: 'Troca de calor', type: 'number', min: 50, max: 1000, step: 25, unit: 'W/°C', help: 'Quanto maior, mais rápido esfria. Sem ventilador, o tanque perde 15 W para cada °C acima do ambiente.' }],
    defaults: { cooling: 250 }, footprint: [0.5, 0.35],
  },
];

export const DEF: Record<string, CompDef> = Object.fromEntries(CATALOG.map((d) => [d.type, d]));
export const CATEGORIES: Category[] = ['Controle', 'Sinalização', 'Movimento', 'Robótica', 'Sensores', 'Fluidos', 'Térmica'];
export const portDef = (type: string, port: string) => DEF[type]?.ports.find((p) => p.id === port);
