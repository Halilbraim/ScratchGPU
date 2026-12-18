/**
 * ScratchGPU ISA v0.1 — Mimari Sabitleri ve 16-Bit Komut Seti Sözlüğü
 *
 * Her tasarım kararının donanım mantığı:
 * - 8 Çekirdek (2^3)      -> 3-bit TID (000..111)
 * - 8 Yazmaç (R0..R7, 2^3)-> 3-bit yazmaç adresi, sıfır bit israfı
 * - 11 Temel Komut        -> 4-bit Opcode (16 yuva, 5 tanesi v0.2 dallanma için boş)
 */

export const NUM_CORES = 8;
export const NUM_REGISTERS = 8;
export const SHARED_MEM_SIZE = 64;
export const GLOBAL_MEM_SIZE = 256;

export type Opcode =
  | 'MOVI'
  | 'LOAD_G'
  | 'STORE_G'
  | 'LOAD_S'
  | 'STORE_S'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'FMA'
  | 'SYNC'
  | 'HALT';

export type OperandReg = number | 'TID'; // 0..7 = R0..R7, 'TID' = Çekirdek Kimliği

export interface LatencyProfile {
  id: 'edu' | 'real';
  label: string;
  register: number;
  shared: number;
  global: number;
}

export const LATENCY_PROFILES: Record<'edu' | 'real', LatencyProfile> = {
  edu: {
    id: 'edu',
    label: 'Eğitim Modu (1 / 2 / 10 cycle)',
    register: 1,
    shared: 2,
    global: 10
  },
  real: {
    id: 'real',
    label: 'Gerçekçi Fizik Modu (1 / 10 / 400 cycle)',
    register: 1,
    shared: 10,
    global: 400
  }
};

export const OPCODE_TABLE: Record<Opcode, { code: number; binary: string; desc: string }> = {
  MOVI:    { code: 0,  binary: '0000', desc: 'Cebe sabit sayı (veya TID) yükle' },
  LOAD_G:  { code: 1,  binary: '0001', desc: 'Global Bellekten (VRAM) cebe oku' },
  STORE_G: { code: 2,  binary: '0010', desc: 'Cepten Global Belleğe (VRAM) yaz' },
  LOAD_S:  { code: 3,  binary: '0011', desc: 'Shared Bellekten (Ortak Masa) oku' },
  STORE_S: { code: 4,  binary: '0100', desc: 'Shared Belleğe (Ortak Masa) yaz' },
  ADD:     { code: 5,  binary: '0101', desc: 'Toplama: Rd = Rs1 + Rs2' },
  SUB:     { code: 6,  binary: '0110', desc: 'Çıkarma: Rd = Rs1 - Rs2' },
  MUL:     { code: 7,  binary: '0111', desc: 'Çarpma: Rd = Rs1 * Rs2' },
  FMA:     { code: 8,  binary: '1000', desc: 'Yapay Zeka FMA: Rd = (Rs1 * Rs2) + Rd' },
  SYNC:    { code: 9,  binary: '1001', desc: 'Bariyer: Tüm 8 çekirdeği eşitle' },
  HALT:    { code: 10, binary: '1010', desc: 'Programı durdur' }
};

export interface Instruction {
  pc: number;
  sourceLine: number;
  rawText: string;
  opcode: Opcode;
  rd?: number;
  rs1?: OperandReg;
  rs2?: OperandReg;
  imm?: number;
  binaryWord: number;     // 16-bit sayısal makine kodu
  binaryFormatted: string; // Örn: "0101 100 001 011 000"
}

/**
 * Bir komutu 16-bit ikili (binary) makine koduna paketler.
 * Format: [4-bit Opcode][3-bit Rd][3-bit Rs1][3-bit Rs2][3-bit Bayraklar]
 */
export function encodeInstruction16(inst: Omit<Instruction, 'binaryWord' | 'binaryFormatted'>): {
  binaryWord: number;
  binaryFormatted: string;
} {
  const op = OPCODE_TABLE[inst.opcode].code & 0xf;
  const rd = (inst.rd ?? 0) & 0x7;

  let word = (op << 12) | (rd << 9);

  if (inst.opcode === 'MOVI') {
    const imm9 = (inst.imm ?? 0) & 0x1ff;
    word |= imm9;
    const opStr = op.toString(2).padStart(4, '0');
    const rdStr = rd.toString(2).padStart(3, '0');
    const immStr = imm9.toString(2).padStart(9, '0');
    return {
      binaryWord: word,
      binaryFormatted: `${opStr} ${rdStr} ${immStr}`
    };
  }

  const rs1IsTid = inst.rs1 === 'TID' ? 1 : 0;
  const rs2IsTid = inst.rs2 === 'TID' ? 1 : 0;
  const rs1Val = typeof inst.rs1 === 'number' ? inst.rs1 & 0x7 : 0;
  const rs2Val = typeof inst.rs2 === 'number' ? inst.rs2 & 0x7 : 0;
  const flags = (rs1IsTid << 1) | rs2IsTid;

  word |= (rs1Val << 6) | (rs2Val << 3) | flags;

  const opStr = op.toString(2).padStart(4, '0');
  const rdStr = rd.toString(2).padStart(3, '0');
  const rs1Str = rs1Val.toString(2).padStart(3, '0');
  const rs2Str = rs2Val.toString(2).padStart(3, '0');
  const flgStr = flags.toString(2).padStart(3, '0');

  return {
    binaryWord: word,
    binaryFormatted: `${opStr} ${rdStr} ${rs1Str} ${rs2Str} ${flgStr}`
  };
}

export function getInstructionLatency(opcode: Opcode, profile: LatencyProfile): number {
  if (opcode === 'LOAD_G' || opcode === 'STORE_G') return profile.global;
  if (opcode === 'LOAD_S' || opcode === 'STORE_S') return profile.shared;
  return profile.register;
}
