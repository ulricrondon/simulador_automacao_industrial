import { CompareOp, Contact, Rung } from '../engine/logic';
import { DEF } from './catalog';
import { CobotPoint, CobotStep, Comp, ProjectDoc, PropValue, Vec3, Wire, emptyProgram } from './types';

const comp = (id: string, type: string, name: string, pos: Vec3, props: Record<string, PropValue> = {}, rot = 0): Comp =>
  ({ id, type, name, pos, rot, props: { ...DEF[type].defaults, ...props } });
const wire = (a: string, ap: string, b: string, bp: string): Wire => ({ id: `w-${a}-${ap}-${b}-${bp}`, a: { c: a, p: ap }, b: { c: b, p: bp } });
const I = (n: number, nc = false): Contact => ({ bank: 'input', signal: n, nc });
const Q = (n: number, nc = false): Contact => ({ bank: 'output', signal: n, nc });
const AI = (channel: number, op: CompareOp, value: number): Contact => ({ bank: 'input', signal: 0, analog: { channel, op, value } });
const AR = (channel: number, op: CompareOp, ref: number, offset: number): Contact => ({ bank: 'input', signal: 0, analog: { channel, op, value: offset, ref } });
const CV = (coil: number, op: '<' | '>=', constant: number): Contact => ({ bank: 'input', signal: 0, compare: { counterCoil: coil, op, constant } });

export interface Template {
  id: string;
  number: number;
  title: string;
  summary: string;
  inputs: string[];
  outputs: string[];
  challenge: string;
  ready: boolean;
  missing?: string;
  build?: () => ProjectDoc;
}

function doc(t: Omit<Template, 'build' | 'ready'>, components: Comp[], wires: Wire[], rungs: Rung[], speed?: number): ProjectDoc {
  return {
    format: 'simind', version: 1,
    meta: { title: t.title, description: t.summary, template: t.id, inputs: t.inputs, outputs: t.outputs, challenge: t.challenge, ...(speed ? { speed } : {}) },
    components, wires, program: { ...emptyProgram(), rungs },
  };
}

const conveyorInfo = {
  id: 'esteira', number: 1, title: 'Esteira transportadora com detecção de objetos',
  summary: 'Um botão liga a esteira, o sensor fotoelétrico conta as caixas e a esteira para sozinha quando o lote de 5 caixas fica completo.',
  inputs: ['Sensor fotoelétrico', 'Botão de partida', 'Botão de parada'],
  outputs: ['Motor da esteira', 'Sinalizador luminoso', 'Contador de objetos'],
  challenge: 'Calcule a velocidade da esteira a partir do intervalo entre objetos detectados.',
};
const levelInfo = {
  id: 'reservatorio', number: 2, title: 'Controle de nível de um reservatório',
  summary: 'Com a chave em automático, a bomba liga quando a água fica abaixo do nível mínimo e desliga ao atingir o máximo. O transmissor mostra o nível contínuo.',
  inputs: ['Sensor de nível mínimo', 'Sensor de nível máximo', 'Transmissor de nível (analógico)'],
  outputs: ['Bomba', 'Válvula', 'Alarmes'],
  challenge: 'Modele matematicamente o enchimento do reservatório e compare com os dados medidos.',
};
const tempInfo = {
  id: 'temperatura', number: 3, title: 'Controle de temperatura',
  summary: 'Em automático, a resistência aquece 150 L de água até 60 °C e mantém entre 58 e 60 °C lendo o PT100. A chave de resfriamento desliga a resistência e liga o ventilador. Simulação acelerada em 50×.',
  inputs: ['Sensor de temperatura (PT100 + transmissor)'],
  outputs: ['Resistência de aquecimento', 'Ventilador', 'Alarme'],
  challenge: 'Meça quanto tempo o sistema leva para atingir determinada temperatura.',
};
const flowInfo = {
  id: 'vazao', number: 4, title: 'Monitoramento e controle de vazão',
  summary: 'A bomba envia água por uma tubulação com sensor de vazão e válvula motorizada. O CLP abre ou fecha a válvula até a vazão ficar na referência de 60 L/min (faixa de 56 a 64). Os pulsos do sensor são contados a cada 30 s.',
  inputs: ['Sensor de vazão', 'Botão de partida', 'Botão de parada'],
  outputs: ['Bomba', 'Válvula de controle', 'Sinalizador'],
  challenge: 'Calcule a vazão e compare com a referência definida. Dica: com 2 pulsos por litro, os pulsos contados em 30 s valem exatamente a vazão em L/min.',
};
const speedInfo = {
  id: 'velocidade', number: 6, title: 'Controle de velocidade de motor',
  summary: 'O inversor de frequência alimenta o motor, e o encoder mede a rotação. O CLP compara a rotação medida (AI0) com a referência do potenciômetro (AI1) e manda o inversor acelerar ou desacelerar até ficarem iguais. A chave de carga aciona um freio para testar a resposta.',
  inputs: ['Encoder (rotação)', 'Referência de velocidade'],
  outputs: ['Inversor de frequência', 'Sinalização'],
  challenge: 'Compare a velocidade desejada com a medida e analise a resposta a mudanças de referência. Clique no potenciômetro para mudar a referência e ligue a carga.',
};
const palletInfo = {
  id: 'paletizacao', number: 8, title: 'Célula de paletização robotizada',
  summary: 'A esteira traz as caixas até o sensor de fim de linha e para. O CLP manda o robô pegar a caixa com a garra a vácuo e empilhá-la no palete (2 × 2 por camada, 3 camadas). A cada caixa depositada o contador soma; com 12 o palete está completo e a linha espera a troca.',
  inputs: ['Sensor de fim de esteira', 'Robô pronto', 'Caixa depositada', 'Chave automático', 'Botão palete trocado'],
  outputs: ['Motor da esteira', 'Iniciar ciclo do robô', 'Palete completo', 'Robô em ciclo'],
  challenge: 'Meça o tempo de ciclo do robô e calcule quantas caixas por hora a célula produz. Depois altere o intervalo do alimentador e descubra quem limita a produção: a esteira ou o robô.',
};
const elevatorInfo = {
  id: 'elevador', number: 5, title: 'Elevador didático com CLP',
  summary: 'Cabine entre o térreo e o 2º andar. Cada botão de chamada leva a cabine ao andar; o sensor do andar desliga o motor. Subir e descer têm intertravamento, e os fins de curso param o motor se um sensor falhar.',
  inputs: ['Sensores de posição', 'Botões dos pavimentos', 'Fins de curso'],
  outputs: ['Motor', 'Comandos de movimento', 'Indicadores'],
  challenge: 'Construa o diagrama de estados e verifique o comportamento do elevador. Dica: desligue o sensor do 2º andar e veja o fim de curso agir.',
};
const trafficInfo = {
  id: 'semaforo', number: 7, title: 'Semáforo inteligente com solicitação de pedestres',
  summary: 'O semáforo fica verde para os carros até um pedestre apertar a botoeira. Depois de uma sequência temporizada, os pedestres atravessam com segurança.',
  inputs: ['Botoeira de pedestres'],
  outputs: ['Luz vermelha', 'Luz amarela', 'Luz verde'],
  challenge: 'Analise como uma solicitação externa altera a sequência normal de operação.',
};

export const TEMPLATES: Template[] = [
  {
    ...conveyorInfo, ready: true,
    build: () => doc(conveyorInfo, [
      comp('plc', 'plc', 'CLP1', [-2.2, 0, -1.5]),
      comp('b1', 'pushbutton', 'B1 Liga', [-3.0, 0, 0.2], { color: 'green' }),
      comp('b0', 'pushbutton', 'B0 Desliga', [-3.0, 0, 0.6], { color: 'red', contact: 'NF' }),
      comp('b2', 'pushbutton', 'B2 Zera contagem', [-3.0, 0, 1.0], { color: 'yellow' }),
      comp('m1', 'conveyor', 'M1 Esteira', [0.2, 0, 0], { length: 3.5, speed: 0.3 }),
      comp('al', 'feeder', 'AL1 Alimentador', [-1.25, 0, 0], { interval: 3 }),
      comp('sf1', 'photo', 'SF1 Sensor', [1.0, 0, -0.55]),
      comp('h1', 'lamp', 'H1 Em operação', [-1.2, 0, -1.5], { color: 'green' }),
      comp('h2', 'lamp', 'H2 Lote completo', [-0.8, 0, -1.5], { color: 'blue' }),
    ], [
      wire('b1', 'out', 'plc', 'I0'), wire('b0', 'out', 'plc', 'I1'), wire('sf1', 'out', 'plc', 'I2'), wire('b2', 'out', 'plc', 'I3'),
      wire('plc', 'Q0', 'm1', 'motor'), wire('plc', 'Q1', 'h1', 'in'), wire('plc', 'Q3', 'h2', 'in'),
    ], [
      { id: 'r1', label: 'Partida e selo do motor (B0 é NF: conduz enquanto não for pressionado)', coil: 0,
        branches: [[I(0), I(1), CV(2, '<', 5)], [Q(0), I(1), CV(2, '<', 5)]] },
      { id: 'r2', label: 'Sinalizador de operação', coil: 1, branches: [[Q(0)]] },
      { id: 'r3', label: 'Contagem de caixas no sensor', coil: 2, branches: [[I(2)]], ctu: { pv: 5, reset: I(3) } },
      { id: 'r4', label: 'Lote completo', coil: 3, branches: [[CV(2, '>=', 5)]] },
    ]),
  },
  {
    ...levelInfo, ready: true,
    build: () => doc(levelInfo, [
      comp('plc', 'plc', 'CLP1', [-2.2, 0, -1.4]),
      comp('r1', 'tank', 'R1 Reservatório', [0.6, 0, 0], { capacity: 200, initial: 15, consumption: 30 }),
      comp('p1', 'pump', 'P1 Bomba', [-0.75, 0, 0.55], { flow: 120 }),
      comp('v1', 'valve', 'V1 Dreno', [1.6, 0, 0.7], { flow: 90 }),
      comp('ls1', 'level', 'LS1 Nível mínimo', [0.0, 0, -0.62], { setpoint: 20 }),
      comp('ls2', 'level', 'LS2 Nível máximo', [0.6, 0, -0.75], { setpoint: 85 }),
      comp('lt1', 'transmitter', 'LT1 Transmissor', [1.25, 0, -0.55]),
      comp('s1', 'selector', 'S1 Automático', [-3.0, 0, 0.1]),
      comp('s2', 'selector', 'S2 Esvaziar', [-3.0, 0, 0.5]),
      comp('h1', 'lamp', 'H1 Bomba ligada', [-1.2, 0, -1.4], { color: 'green' }),
      comp('h2', 'lamp', 'H2 Alarme nível baixo', [-0.8, 0, -1.4], { color: 'red' }),
    ], [
      wire('s1', 'out', 'plc', 'I0'), wire('ls1', 'out', 'plc', 'I1'), wire('ls2', 'out', 'plc', 'I2'), wire('s2', 'out', 'plc', 'I3'),
      wire('lt1', 'out', 'plc', 'AI0'),
      wire('plc', 'Q0', 'p1', 'in'), wire('plc', 'Q1', 'v1', 'in'), wire('plc', 'Q2', 'h2', 'in'), wire('plc', 'Q3', 'h1', 'in'),
    ], [
      { id: 'r1', label: 'Bomba: liga abaixo do mínimo e mantém até o máximo', coil: 0,
        branches: [[I(0), I(1, true), I(2, true)], [I(0), Q(0), I(2, true)]] },
      { id: 'r2', label: 'Válvula de dreno pela chave S2', coil: 1, branches: [[I(3)]] },
      { id: 'r3', label: 'Alarme de nível baixo', coil: 2, branches: [[I(1, true)]] },
      { id: 'r4', label: 'Sinalizador de bomba ligada', coil: 3, branches: [[Q(0)]] },
    ]),
  },
  {
    ...tempInfo, ready: true,
    build: () => doc(tempInfo, [
      comp('plc', 'plc', 'CLP1', [-2.2, 0, -1.4]),
      comp('r1', 'tank', 'R1 Tanque', [0.6, 0, 0], { capacity: 200, initial: 75, consumption: 0, temp0: 25 }),
      comp('e1', 'heater', 'E1 Resistência', [0.78, 0, 0.12], { power: 9 }),
      comp('tt1', 'pt100', 'TT1 PT100', [0.38, 0, -0.18]),
      comp('vt1', 'fan', 'VT1 Ventilador', [0.6, 0, 1.3], { cooling: 250 }, Math.PI),
      comp('s1', 'selector', 'S1 Automático', [-3.0, 0, 0.1]),
      comp('s2', 'selector', 'S2 Resfriamento', [-3.0, 0, 0.5]),
      comp('h1', 'lamp', 'H1 Aquecendo', [-1.2, 0, -1.4], { color: 'yellow' }),
      comp('h2', 'lamp', 'H2 Temperatura atingida', [-0.8, 0, -1.4], { color: 'green' }),
      comp('h3', 'lamp', 'H3 Alarme', [-0.4, 0, -1.4], { color: 'red' }),
    ], [
      wire('s1', 'out', 'plc', 'I0'), wire('s2', 'out', 'plc', 'I1'), wire('tt1', 'out', 'plc', 'AI0'),
      wire('plc', 'Q0', 'e1', 'in'), wire('plc', 'Q1', 'vt1', 'in'), wire('plc', 'Q2', 'h3', 'in'),
      wire('plc', 'Q3', 'h2', 'in'), wire('plc', 'Q4', 'h1', 'in'),
    ], [
      { id: 'r1', label: 'Resistência: liga abaixo de 58 °C e mantém até 60 °C', coil: 0,
        branches: [[I(0), I(1, true), AI(0, '<', 58)], [I(0), I(1, true), Q(0), AI(0, '<', 60)]] },
      { id: 'r2', label: 'Ventilador pela chave de resfriamento', coil: 1, branches: [[I(1)]] },
      { id: 'r3', label: 'Alarme de sobretemperatura', coil: 2, branches: [[AI(0, '>=', 70)]] },
      { id: 'r4', label: 'Temperatura atingida', coil: 3, branches: [[AI(0, '>=', 58)]] },
      { id: 'r5', label: 'Sinalizador de aquecimento', coil: 4, branches: [[Q(0)]] },
    ], 50),
  },
  {
    ...flowInfo, ready: true,
    build: () => doc(flowInfo, [
      comp('plc', 'plc', 'CLP1', [-2.4, 0, -1.3]),
      comp('r1', 'tank', 'R1 Reservatório', [1.5, 0, 0], { capacity: 500, initial: 50, consumption: 60 }),
      comp('p1', 'pump', 'P1 Bomba', [-0.9, 0, 0.8], { flow: 120 }),
      comp('ft1', 'flowmeter', 'FT1 Sensor de vazão', [-0.15, 0, 0.8], { kfactor: 2 }),
      comp('fv1', 'ctrlvalve', 'FV1 Válvula de controle', [0.55, 0, 0.8], { stroke: 30, initial: 20 }),
      comp('b1', 'pushbutton', 'B1 Partida', [-3.0, 0, 0.3], { color: 'green' }),
      comp('b0', 'pushbutton', 'B0 Parada', [-3.0, 0, 0.7], { color: 'red', contact: 'NF' }),
      comp('h1', 'lamp', 'H1 Bomba ligada', [-1.4, 0, -1.3], { color: 'green' }),
      comp('h2', 'lamp', 'H2 Vazão na referência', [-1.0, 0, -1.3], { color: 'blue' }),
    ], [
      wire('b1', 'out', 'plc', 'I0'), wire('b0', 'out', 'plc', 'I1'), wire('ft1', 'pulse', 'plc', 'I2'),
      wire('ft1', 'out', 'plc', 'AI0'), wire('fv1', 'position', 'plc', 'AI1'),
      wire('plc', 'Q0', 'p1', 'in'), wire('plc', 'Q1', 'fv1', 'open'), wire('plc', 'Q2', 'fv1', 'close'),
      wire('plc', 'Q3', 'h2', 'in'), wire('plc', 'Q4', 'h1', 'in'),
    ], [
      { id: 'r1', label: 'Partida e selo da bomba (B0 é NF)', coil: 0, branches: [[I(0), I(1)], [Q(0), I(1)]] },
      { id: 'r2', label: 'Abrir a válvula enquanto a vazão estiver abaixo de 56 L/min', coil: 1, branches: [[Q(0), AI(0, '<', 56), Q(2, true)]] },
      { id: 'r3', label: 'Fechar a válvula enquanto a vazão estiver acima de 64 L/min', coil: 2, branches: [[Q(0), AI(0, '>', 64), Q(1, true)]] },
      { id: 'r4', label: 'Vazão na referência (56 a 64 L/min)', coil: 3, branches: [[Q(0), AI(0, '>=', 56), AI(0, '<=', 64)]] },
      { id: 'r5', label: 'Sinalizador de bomba ligada', coil: 4, branches: [[Q(0)]] },
      { id: 'r6', label: 'Janela de medição de 30 s (reinicia sozinha)', coil: 6, tonUs: 30_000_000, branches: [[Q(0), Q(6, true)]] },
      { id: 'r7', label: 'Conta os pulsos do sensor na janela', coil: 5, branches: [[I(2)]], ctu: { pv: 999, reset: Q(6) } },
    ]),
  },
  {
    ...elevatorInfo, ready: true,
    build: () => doc(elevatorInfo, [
      comp('plc', 'plc', 'CLP1', [-2.2, 0, -1.4]),
      comp('el1', 'elevator', 'EL1 Elevador', [0.8, 0, -0.3], { height: 1.5, speed: 0.25 }),
      comp('b1', 'pushbutton', 'B1 Chamar térreo', [-0.2, 0, 0.6], { color: 'green' }),
      comp('b2', 'pushbutton', 'B2 Chamar 2º andar', [-0.6, 0, 0.6], { color: 'blue' }),
      comp('h1', 'lamp', 'H1 No térreo', [-1.2, 0, -1.4], { color: 'green' }),
      comp('h2', 'lamp', 'H2 No 2º andar', [-0.8, 0, -1.4], { color: 'blue' }),
      comp('h3', 'lamp', 'H3 Em movimento', [-0.4, 0, -1.4], { color: 'yellow' }),
    ], [
      wire('b1', 'out', 'plc', 'I0'), wire('b2', 'out', 'plc', 'I1'),
      wire('el1', 'floor1', 'plc', 'I2'), wire('el1', 'floor2', 'plc', 'I3'),
      wire('el1', 'limitBottom', 'plc', 'I4'), wire('el1', 'limitTop', 'plc', 'I5'),
      wire('plc', 'Q0', 'el1', 'down'), wire('plc', 'Q1', 'el1', 'up'),
      wire('plc', 'Q2', 'h1', 'in'), wire('plc', 'Q3', 'h2', 'in'), wire('plc', 'Q4', 'h3', 'in'),
    ], [
      { id: 'r1', label: 'Descer: chamada do térreo, até o sensor do térreo (intertravado com subir)', coil: 0,
        branches: [[I(0), I(2, true), Q(1, true), I(4, true)], [Q(0), I(2, true), Q(1, true), I(4, true)]] },
      { id: 'r2', label: 'Subir: chamada do 2º andar, até o sensor do 2º andar (intertravado com descer)', coil: 1,
        branches: [[I(1), I(3, true), Q(0, true), I(5, true)], [Q(1), I(3, true), Q(0, true), I(5, true)]] },
      { id: 'r3', label: 'Indicador: cabine no térreo', coil: 2, branches: [[I(2)]] },
      { id: 'r4', label: 'Indicador: cabine no 2º andar', coil: 3, branches: [[I(3)]] },
      { id: 'r5', label: 'Indicador: em movimento', coil: 4, branches: [[Q(0)], [Q(1)]] },
    ]),
  },
  {
    ...speedInfo, ready: true,
    build: () => doc(speedInfo, [
      comp('plc', 'plc', 'CLP1', [-2.3, 0, -1.3]),
      comp('u1', 'vfd', 'U1 Inversor', [-0.4, 0, -1.3], { ramp: 3, fmax: 60 }),
      comp('m1', 'motor', 'M1 Motor', [0.8, 0, 0.2]),
      comp('rp1', 'pot', 'RP1 Referência', [-3.0, 0, 0.1], { initial: 900, step: 300 }),
      comp('s1', 'selector', 'S1 Liga', [-3.0, 0, 0.5]),
      comp('s2', 'selector', 'S2 Carga', [-3.0, 0, 0.9]),
      comp('h1', 'lamp', 'H1 Velocidade OK', [-1.55, 0, -1.3], { color: 'green' }),
      comp('h2', 'lamp', 'H2 Inversor ligado', [-1.2, 0, -1.3], { color: 'yellow' }),
    ], [
      wire('s1', 'out', 'plc', 'I0'), wire('s2', 'out', 'plc', 'I1'),
      wire('m1', 'rpm', 'plc', 'AI0'), wire('rp1', 'out', 'plc', 'AI1'),
      wire('plc', 'Q0', 'u1', 'run'), wire('plc', 'Q0', 'h2', 'in'), wire('plc', 'Q1', 'u1', 'up'), wire('plc', 'Q2', 'u1', 'down'),
      wire('plc', 'Q3', 'h1', 'in'), wire('plc', 'Q4', 'm1', 'brake'),
    ], [
      { id: 'r1', label: 'Habilita o inversor (RUN)', coil: 0, branches: [[I(0)]] },
      { id: 'r2', label: 'Acelerar enquanto a rotação estiver 20 rpm abaixo da referência', coil: 1, branches: [[I(0), AR(0, '<', 1, -20), Q(2, true)]] },
      { id: 'r3', label: 'Desacelerar enquanto a rotação estiver 20 rpm acima da referência', coil: 2, branches: [[I(0), AR(0, '>', 1, 20), Q(1, true)]] },
      { id: 'r4', label: 'Velocidade OK (até 40 rpm de diferença)', coil: 3, branches: [[I(0), AR(0, '>=', 1, -40), AR(0, '<=', 1, 40)]] },
      { id: 'r5', label: 'Freio de carga pela chave S2', coil: 4, branches: [[I(1)]] },
    ]),
  },
  {
    ...trafficInfo, ready: true,
    build: () => doc(trafficInfo, [
      comp('plc', 'plc', 'CLP1', [-2.2, 0, -1.5]),
      comp('sv1', 'traffic', 'SV1 Semáforo veicular', [1.3, 0, -0.9]),
      comp('sp1', 'pedlight', 'SP1 Semáforo pedestre', [-0.5, 0, 1.1], {}, Math.PI / 2),
      comp('b1', 'pushbutton', 'B1 Botoeira', [-0.95, 0, 1.1], { color: 'yellow' }),
    ], [
      wire('b1', 'out', 'plc', 'I0'),
      wire('plc', 'Q0', 'sv1', 'green'), wire('plc', 'Q1', 'sv1', 'yellow'), wire('plc', 'Q2', 'sv1', 'red'),
      wire('plc', 'Q2', 'sp1', 'green'), wire('plc', 'Q3', 'sp1', 'red'),
    ], [
      { id: 'r1', label: 'Memória da solicitação do pedestre', coil: 4, branches: [[I(0)], [Q(4), Q(7, true)]] },
      { id: 'r2', label: 'Verde dos carros ainda por 2 s', coil: 5, tonUs: 2_000_000, branches: [[Q(4)]] },
      { id: 'r3', label: 'Fim do amarelo (2 s + 3 s)', coil: 6, tonUs: 5_000_000, branches: [[Q(4)]] },
      { id: 'r4', label: 'Fim da travessia (5 s + 6 s)', coil: 7, tonUs: 11_000_000, branches: [[Q(4)]] },
      { id: 'r5', label: 'Verde dos carros', coil: 0, branches: [[Q(5, true)]] },
      { id: 'r6', label: 'Amarelo dos carros', coil: 1, branches: [[Q(5), Q(6, true)]] },
      { id: 'r7', label: 'Vermelho dos carros e verde do pedestre', coil: 2, branches: [[Q(6)]] },
      { id: 'r8', label: 'Vermelho do pedestre', coil: 3, branches: [[Q(6, true)]] },
    ]),
  },
];

TEMPLATES.push({
  ...palletInfo, ready: true,
  build: () => doc(palletInfo, [
    comp('plc', 'plc', 'CLP1', [-2.6, 0, -1.7]),
    comp('m1', 'conveyor', 'M1 Esteira de entrada', [-1.45, 0, 0], { length: 3, speed: 0.35 }),
    comp('al', 'feeder', 'AL1 Alimentador', [-2.6, 0, 0], { interval: 4 }),
    comp('sf1', 'photo', 'SF1 Fim da esteira', [-0.15, 0, -0.55]),
    comp('rb1', 'robot', 'RB1 Robô paletizador', [0.95, 0, -0.1]),
    comp('pl1', 'pallet', 'PL1 Palete', [0.95, 0, 1.35], { layers: 3 }, Math.PI / 2),
    comp('cp1', 'fence', 'CP1 Cerca', [0.95, 0, -1.35], { length: 3 }),
    comp('cp2', 'fence', 'CP2 Cerca', [2.45, 0, 0.2], { length: 3 }, Math.PI / 2),
    comp('s1', 'selector', 'S1 Automático', [-3.4, 0, 0.5]),
    comp('b1', 'pushbutton', 'B1 Palete trocado', [-3.4, 0, 0.9], { color: 'yellow' }),
    comp('h1', 'lamp', 'H1 Palete completo', [-1.7, 0, -1.7], { color: 'blue' }),
    comp('h2', 'lamp', 'H2 Robô em ciclo', [-1.3, 0, -1.7], { color: 'yellow' }),
  ], [
    wire('s1', 'out', 'plc', 'I0'), wire('sf1', 'out', 'plc', 'I1'), wire('rb1', 'ready', 'plc', 'I2'),
    wire('rb1', 'placed', 'plc', 'I3'), wire('b1', 'out', 'plc', 'I4'),
    wire('plc', 'Q0', 'm1', 'motor'), wire('plc', 'Q1', 'rb1', 'start'), wire('plc', 'Q3', 'h1', 'in'),
    wire('plc', 'Q4', 'rb1', 'newPallet'), wire('plc', 'Q5', 'h2', 'in'),
  ], [
    { id: 'r1', label: 'Esteira anda enquanto não há caixa no fim e o palete não está completo', coil: 0, branches: [[I(0), I(1, true), CV(2, '<', 12)]] },
    { id: 'r2', label: 'Robô inicia o ciclo: caixa no fim, robô pronto e palete com espaço', coil: 1, branches: [[I(0), I(1), I(2), CV(2, '<', 12)]] },
    { id: 'r3', label: 'Conta as caixas depositadas no palete (zera na troca)', coil: 2, branches: [[I(3)]], ctu: { pv: 12, reset: I(4) } },
    { id: 'r4', label: 'Palete completo', coil: 3, branches: [[CV(2, '>=', 12)]] },
    { id: 'r5', label: 'Troca do palete: o robô recebe um palete vazio', coil: 4, branches: [[I(4)]] },
    { id: 'r6', label: 'Sinalizador de robô em ciclo', coil: 5, branches: [[I(0), I(2, true)]] },
  ]),
});

// ---------------------------------------------------------------------------------------------
// 9: collaborative robot taught by points: table -> conveyor pick and place
const cobotInfo = {
  id: 'cobot', number: 9, title: 'Robô colaborativo: pick and place por pontos',
  summary: 'O cobot foi ensinado ponto a ponto: pega as 4 caixas da mesa, uma de cada vez, e as coloca na esteira. O CLP dá o INICIAR, conta as caixas que passam no sensor e acende "mesa vazia" quando o programa termina. Selecione o robô para ver os pontos e o programa.',
  inputs: ['Robô executando', 'Programa concluído', 'Sensor da esteira', 'Chave automático', 'Botão repor caixas'],
  outputs: ['Iniciar programa do robô', 'Motor da esteira', 'Repor caixas na mesa', 'Mesa vazia', 'Robô trabalhando'],
  challenge: 'Ensine um novo ponto com o pendant e mude o programa para empilhar as caixas na mesa em vez de levá-las à esteira. Depois reduza o tempo de ciclo ajustando velocidades e pontos de aproximação.',
};
const SLOT_X = [-0.45, -0.15, 0.15, 0.45];
const cobotPoints: CobotPoint[] = [
  { name: 'Casa', x: 0.35, y: 0, z: 1.25, rz: 0 },
  { name: 'Passagem', x: 0.55, y: 0, z: 1.2, rz: 0 },
  { name: 'Aprox_esteira', x: 0, y: 0.85, z: 1.2, rz: 0 },
  { name: 'Solta_esteira', x: 0, y: 0.85, z: 0.98, rz: 0 },
  ...SLOT_X.flatMap((x, i): CobotPoint[] => [
    { name: `Aprox_C${i + 1}`, x, y: -0.75, z: 1.2, rz: 0 },
    { name: `Pega_C${i + 1}`, x, y: -0.75, z: 0.99, rz: 0 },
  ]),
];
const mv = (point: string, speed: number): CobotStep => ({ op: 'move', point, speed });
const cobotSteps: CobotStep[] = [
  mv('Casa', 60),
  ...SLOT_X.flatMap((_, i): CobotStep[] => [
    mv(`Aprox_C${i + 1}`, 80), mv(`Pega_C${i + 1}`, 30), { op: 'grip' }, mv(`Aprox_C${i + 1}`, 50),
    mv('Passagem', 80), mv('Aprox_esteira', 80), mv('Solta_esteira', 30), { op: 'release' }, mv('Aprox_esteira', 50), mv('Passagem', 80),
  ]),
  mv('Casa', 60),
];

TEMPLATES.push({
  ...cobotInfo, ready: true,
  build: () => doc(cobotInfo, [
    comp('plc', 'plc', 'CLP1', [-2.2, 0, -1.9]),
    { ...comp('cb1', 'cobot', 'CB1 Cobot', [0, 0, 0]), program: { points: structuredClone(cobotPoints), steps: structuredClone(cobotSteps), loop: false } },
    comp('mt1', 'table', 'MT1 Mesa', [0, 0, 0.75], { boxes: 4 }),
    comp('m1', 'conveyor', 'M1 Esteira de saída', [0.3, 0, -0.85], { length: 3, speed: 0.3 }),
    comp('sf1', 'photo', 'SF1 Saída', [1.5, 0, -1.4]),
    comp('s1', 'selector', 'S1 Automático', [-2.8, 0, 0.4]),
    comp('b1', 'pushbutton', 'B1 Repor caixas', [-2.8, 0, 0.8], { color: 'yellow' }),
    comp('h1', 'lamp', 'H1 Mesa vazia', [-1.2, 0, -1.9], { color: 'blue' }),
    comp('h2', 'lamp', 'H2 Robô trabalhando', [-0.8, 0, -1.9], { color: 'yellow' }),
  ], [
    wire('s1', 'out', 'plc', 'I0'), wire('b1', 'out', 'plc', 'I1'), wire('cb1', 'busy', 'plc', 'I2'),
    wire('cb1', 'done', 'plc', 'I3'), wire('sf1', 'out', 'plc', 'I4'),
    wire('plc', 'Q0', 'm1', 'motor'), wire('plc', 'Q1', 'cb1', 'start'), wire('plc', 'Q3', 'h1', 'in'),
    wire('plc', 'Q4', 'mt1', 'refill'), wire('plc', 'Q5', 'h2', 'in'),
  ], [
    { id: 'r1', label: 'Esteira de saída anda em automático', coil: 0, branches: [[I(0)]] },
    { id: 'r2', label: 'INICIAR o programa do robô (parado, sem pulso de fim e mesa não vazia)', coil: 1, branches: [[I(0), I(2, true), I(3, true), Q(3, true)]] },
    { id: 'r3', label: 'Conta as caixas que passam no sensor de saída', coil: 2, branches: [[I(4)]], ctu: { pv: 4, reset: I(1) } },
    { id: 'r4', label: 'Mesa vazia: memoriza o fim do programa até repor as caixas', coil: 3, branches: [[I(3)], [Q(3), I(1, true)]] },
    { id: 'r5', label: 'Repor as caixas na mesa', coil: 4, branches: [[I(1)]] },
    { id: 'r6', label: 'Sinalizador de robô trabalhando', coil: 5, branches: [[I(2)]] },
  ]),
});

// ---------------------------------------------------------------------------------------------
// 10: sorting by colour and material, 11: pneumatic sequence A+ B+ B- A-
const sortInfo = {
  id: 'separacao', number: 10, title: 'Separação de peças por cor e material',
  summary: 'Caixas pardas, azuis e metálicas chegam misturadas. O sensor de cor manda o cilindro 1 desviar as azuis; o sensor indutivo manda o cilindro 2 desviar as metálicas. Só as pardas chegam ao fim. A IHM liga e desliga a linha, e o botão de emergência para tudo.',
  inputs: ['Botões da IHM', 'Sensor de cor', 'Sensor indutivo', 'Sensor de fim de linha', 'Emergência'],
  outputs: ['Motor da esteira', 'Cilindros de desvio', 'Indicadores da IHM'],
  challenge: 'Conte quantas peças de cada tipo passaram e calcule a porcentagem de cada uma. Depois descubra o menor tempo de pulso (TP) que ainda desvia todas as caixas.',
};
const seqInfo = {
  id: 'sequencia', number: 11, title: 'Sequência pneumática A+ B+ B− A−',
  summary: 'Estação de fixação e estampagem: o cilindro A prende a peça, o B estampa e volta, e só então A solta. A sequência é feita com SET/RESET e uma memória de etapa, lendo os sensores de fim de curso. A partida é pela IHM.',
  inputs: ['Botão de partida (IHM)', 'Sensores a0, a1, b0, b1', 'Emergência'],
  outputs: ['Solenoide do cilindro A', 'Solenoide do cilindro B', 'Indicadores da IHM'],
  challenge: 'Desenhe o diagrama trajeto-passo da sequência e meça o tempo de um ciclo completo. Depois mude para A+ B+ A− B− e veja o que precisa mudar no programa.',
};

TEMPLATES.push({
  ...sortInfo, ready: true,
  build: () => doc(sortInfo, [
    comp('plc', 'plc', 'CLP1', [-2.6, 0, -1.6]),
    comp('ihm', 'hmi', 'IHM1 Operação', [-1.5, 0, -1.55], { b1: 'Partida', b2: 'Parada', b3: '—', b4: '—', l1: 'Em operação', l2: 'Desvio azul', l3: 'Desvio metal', l4: 'Emergência' }),
    comp('em1', 'estop', 'EM1 Emergência', [-3.1, 0, 0.3]),
    comp('m1', 'conveyor', 'M1 Esteira', [0, 0, 0], { length: 4, speed: 0.3 }),
    comp('al', 'feeder', 'AL1 Alimentador', [-1.6, 0, 0], { interval: 2.5, mix: 'mista' }),
    comp('sc1', 'colorsensor', 'SC1 Cor azul', [-0.42, 0, -0.55], { color: 'azul' }),
    comp('cl1', 'cylinder', 'CL1 Desvio azul', [-0.2, 0, -0.8], { valve: 'mono', time: 0.4 }),
    comp('si1', 'inductive', 'SI1 Metal', [0.63, 0, -0.55]),
    comp('cl2', 'cylinder', 'CL2 Desvio metal', [0.85, 0, -0.8], { valve: 'mono', time: 0.4 }),
    comp('sf1', 'photo', 'SF1 Fim de linha', [1.7, 0, -0.55]),
  ], [
    wire('ihm', 'b1', 'plc', 'I0'), wire('ihm', 'b2', 'plc', 'I1'), wire('sc1', 'out', 'plc', 'I2'), wire('si1', 'out', 'plc', 'I3'),
    wire('sf1', 'out', 'plc', 'I4'), wire('em1', 'out', 'plc', 'I5'),
    wire('plc', 'Q0', 'm1', 'motor'), wire('plc', 'Q1', 'cl1', 'extend'), wire('plc', 'Q2', 'cl2', 'extend'),
    wire('plc', 'Q7', 'ihm', 'l1'), wire('plc', 'Q1', 'ihm', 'l2'), wire('plc', 'Q2', 'ihm', 'l3'), wire('plc', 'Q6', 'ihm', 'l4'),
  ], [
    { id: 'r1', label: 'Partida pela IHM liga a linha (com emergência liberada)', coil: 7, mode: 'set', branches: [[I(0), I(5)]] },
    { id: 'r2', label: 'Parada pela IHM desliga a linha', coil: 7, mode: 'reset', branches: [[I(1)]] },
    { id: 'r3', label: 'Emergência acionada desliga a linha', coil: 7, mode: 'reset', branches: [[I(5, true)]] },
    { id: 'r4', label: 'Motor da esteira', coil: 0, branches: [[Q(7)]] },
    { id: 'r5', label: 'Caixa azul: pulso de 1 s no cilindro 1', coil: 1, tpUs: 1_000_000, branches: [[Q(0), I(2)]] },
    { id: 'r6', label: 'Peça metálica: pulso de 1 s no cilindro 2', coil: 2, tpUs: 1_000_000, branches: [[Q(0), I(3)]] },
    { id: 'r7', label: 'Conta as azuis (a parada zera)', coil: 3, ctu: { pv: 999, reset: I(1) }, branches: [[I(2)]] },
    { id: 'r8', label: 'Conta as metálicas (a parada zera)', coil: 4, ctu: { pv: 999, reset: I(1) }, branches: [[I(3)]] },
    { id: 'r9', label: 'Conta as pardas no fim da linha (a parada zera)', coil: 5, ctu: { pv: 999, reset: I(1) }, branches: [[I(4)]] },
    { id: 'r10', label: 'Indicador de emergência', coil: 6, branches: [[I(5, true)]] },
  ]),
});

TEMPLATES.push({
  ...seqInfo, ready: true,
  build: () => doc(seqInfo, [
    comp('plc', 'plc', 'CLP1', [-2.4, 0, -1.6]),
    comp('ihm', 'hmi', 'IHM1 Estação', [-1.3, 0, -1.55], { b1: 'Partida', b2: '—', b3: '—', b4: '—', l1: 'A avançando', l2: 'B avançando', l3: 'Ciclo concluído', l4: 'Emergência' }),
    comp('em1', 'estop', 'EM1 Emergência', [-2.9, 0, 0.4]),
    comp('mt1', 'table', 'MT1 Fixação', [0, 0, 0], { boxes: 1 }),
    comp('ca', 'cylinder', 'CA Cilindro A (fixação)', [-0.45, 0, 0.75], { valve: 'mono', time: 0.6 }, Math.PI),
    comp('cb', 'cylinder', 'CB Cilindro B (estampa)', [-1.18, 0, 0], { valve: 'mono', time: 0.5 }, Math.PI / 2),
  ], [
    wire('ihm', 'b1', 'plc', 'I0'), wire('ca', 'endRet', 'plc', 'I1'), wire('ca', 'endExt', 'plc', 'I2'),
    wire('cb', 'endRet', 'plc', 'I3'), wire('cb', 'endExt', 'plc', 'I4'), wire('em1', 'out', 'plc', 'I5'),
    wire('plc', 'Q0', 'ca', 'extend'), wire('plc', 'Q1', 'cb', 'extend'),
    wire('plc', 'Q0', 'ihm', 'l1'), wire('plc', 'Q1', 'ihm', 'l2'), wire('plc', 'Q4', 'ihm', 'l3'), wire('plc', 'Q5', 'ihm', 'l4'),
  ], [
    { id: 'r1', label: 'A+ : partida com A e B recuados (passo 1)', coil: 0, mode: 'set', branches: [[I(0), I(1), I(3), Q(2, true), I(5)]] },
    { id: 'r2', label: 'B+ : A chegou em a1 (passo 2)', coil: 1, mode: 'set', branches: [[I(2), Q(2, true)]] },
    { id: 'r3', label: 'Memória: B estampou (b1)', coil: 2, mode: 'set', branches: [[I(4)]] },
    { id: 'r4', label: 'B− : B chegou em b1 (passo 3)', coil: 1, mode: 'reset', branches: [[I(4)]] },
    { id: 'r5', label: 'A− : B voltou para b0 (passo 4)', coil: 0, mode: 'reset', branches: [[Q(2), I(3)]] },
    { id: 'r6', label: 'Fim do ciclo: A voltou para a0, apaga a memória', coil: 2, mode: 'reset', branches: [[I(1), Q(0, true)]] },
    { id: 'r7', label: 'Emergência: recolhe A', coil: 0, mode: 'reset', branches: [[I(5, true)]] },
    { id: 'r8', label: 'Emergência: recolhe B', coil: 1, mode: 'reset', branches: [[I(5, true)]] },
    { id: 'r9', label: 'Emergência: apaga a memória', coil: 2, mode: 'reset', branches: [[I(5, true)]] },
    { id: 'r10', label: 'Conta os ciclos (a emergência zera)', coil: 3, ctu: { pv: 999, reset: I(5, true) }, branches: [[Q(2)]] },
    { id: 'r11', label: 'Ciclo concluído: pulso de 1,5 s quando A volta', coil: 4, tpUs: 1_500_000, branches: [[Q(2), I(1)]] },
    { id: 'r12', label: 'Indicador de emergência', coil: 5, branches: [[I(5, true)]] },
  ]),
});

export const blankProject = (): ProjectDoc => ({
  format: 'simind', version: 1, meta: { title: 'Projeto sem título' },
  components: [comp('plc', 'plc', 'CLP1', [-2, 0, -1.4])], wires: [], program: emptyProgram(),
});
