// Modelos 3D disponíveis para o assistente Mega (definido pelo Administrador)
export const MEGA_AVATAR_MODELS = [
  {
    id: 'model1',
    code: 'Modelo 1',
    name: 'Mega Futurista 3D',
    description: 'Design aerodinâmico em cerâmica branca brilhante com corpo flutuante em cápsula e acabamento minimalista.',
    badge: 'Clássico 3D',
  },
  {
    id: 'model2',
    code: 'Modelo 2',
    name: 'Mega Chibi Cartoon 3D',
    description: 'Visual estilizado cartoon inspirado nos stickers: capacete arredondado robusto, fones azuis, ombros esportivos, mãozinhas articuladas e contorno nítido.',
    badge: 'Estilo Sticker 3D',
  },
];

// Definições das expressões animadas da Mega (3D + visor LED)
export const MEGA_EXPRESSIONS = {
  idle: { label: 'Normal', antenna: 0x38bdf8, trackScale: 1.0 },
  hello: { label: 'Olá', antenna: 0x38bdf8, trackScale: 0.9 },
  thinking: { label: 'Pensando', antenna: 0x60a5fa, trackScale: 0.75 },
  idea: { label: 'Ideia', antenna: 0xfacc15, trackScale: 0.85 },
  love: { label: 'Carinho', antenna: 0xf43f5e, trackScale: 0.85 },
  lovestruck: { label: 'Apaixonada', antenna: 0xf43f5e, trackScale: 0.8 },
  cheer: { label: 'Comemorando', antenna: 0xfbbf24, trackScale: 0.75 },
  party: { label: 'Festa', antenna: 0xa855f7, trackScale: 0.75 },
  laugh: { label: 'Rindo', antenna: 0x38bdf8, trackScale: 0.65 },
  work: { label: 'Trabalhando', antenna: 0x2563eb, trackScale: 0.85 },
  sad: { label: 'Triste', antenna: 0x64748b, trackScale: 0.5 },
  ok: { label: 'Tudo certo', antenna: 0x22c55e, trackScale: 0.9 },
  angry: { label: 'Brava', antenna: 0xef4444, trackScale: 0.8 },
  alert: { label: 'Atenção!', antenna: 0xfacc15, trackScale: 0.9 },
  sleep: { label: 'Dormindo', antenna: 0x475569, trackScale: 0.12 },
  learn: { label: 'Aprendendo', antenna: 0x3b82f6, trackScale: 0.9 },
};
