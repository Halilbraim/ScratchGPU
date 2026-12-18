/**
 * ScratchGPU Assembler — İnsan okunabilir assembly kodunu 16-bit GPU komutlarına çevirir.
 */

import {
  encodeInstruction16,
  Instruction,
  NUM_REGISTERS,
  Opcode,
  OPCODE_TABLE,
  OperandReg
} from './isa';

export interface AssembleResult {
  instructions: Instruction[];
  errors: string[];
}

function parseRegister(token: string, allowTid: boolean, lineNum: number): OperandReg {
  const clean = token.trim().toUpperCase();
  if (clean === 'TID') {
    if (!allowTid) {
      throw new Error(`Satır ${lineNum}: TID salt okunurdur, hedef yazmaç olarak kullanılamaz.`);
    }
    return 'TID';
  }
  const match = /^R([0-7])$/.exec(clean);
  if (!match) {
    throw new Error(`Satır ${lineNum}: Geçersiz yazmaç "${token}". R0..R${NUM_REGISTERS - 1}${allowTid ? ' veya TID' : ''} kullanın.`);
  }
  return Number(match[1]);
}

function parseBracketReg(token: string, lineNum: number): OperandReg {
  const clean = token.trim();
  const match = /^\[(.+)\]$/.exec(clean);
  if (!match) {
    throw new Error(`Satır ${lineNum}: Bellek adresi köşeli parantez içinde olmalı, örn: [R0] (gelen: "${token}").`);
  }
  return parseRegister(match[1], true, lineNum);
}

function parseImmediate(token: string, lineNum: number): number {
  const val = Number(token.trim());
  if (!Number.isFinite(val)) {
    throw new Error(`Satır ${lineNum}: Geçersiz sabit sayı "${token}".`);
  }
  return val;
}

export function assemble(source: string): AssembleResult {
  const lines = source.split(/\r?\n/);
  const instructions: Instruction[] = [];
  const errors: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    // ';' sonrasını yorum olarak temizle
    const noComment = lines[i].split(';')[0].trim();
    if (!noComment) continue;

    // İlk kelime Opcode, kalanlar virgülle ayrılmış operandlar
    const firstSpace = noComment.search(/\s/);
    const opRaw = (firstSpace === -1 ? noComment : noComment.slice(0, firstSpace)).toUpperCase();
    const rest = firstSpace === -1 ? '' : noComment.slice(firstSpace).trim();
    const args = rest ? rest.split(',').map((s) => s.trim()).filter(Boolean) : [];

    if (!(opRaw in OPCODE_TABLE)) {
      errors.push(`Satır ${lineNum}: Bilinmeyen komut "${opRaw}".`);
      continue;
    }

    const opcode = opRaw as Opcode;
    const pc = instructions.length;

    try {
      let partial: Omit<Instruction, 'binaryWord' | 'binaryFormatted'>;

      switch (opcode) {
        case 'MOVI': {
          if (args.length !== 2) throw new Error(`Satır ${lineNum}: MOVI için 2 parametre gerekir (MOVI Rd, sayı).`);
          const rd = parseRegister(args[0], false, lineNum) as number;
          const imm = parseImmediate(args[1], lineNum);
          partial = { pc, sourceLine: lineNum, rawText: noComment, opcode, rd, imm };
          break;
        }
        case 'LOAD_G':
        case 'LOAD_S': {
          if (args.length !== 2) throw new Error(`Satır ${lineNum}: ${opcode} için 2 parametre gerekir (${opcode} Rd, [Rs]).`);
          const rd = parseRegister(args[0], false, lineNum) as number;
          const rs1 = parseBracketReg(args[1], lineNum);
          partial = { pc, sourceLine: lineNum, rawText: noComment, opcode, rd, rs1 };
          break;
        }
        case 'STORE_G':
        case 'STORE_S': {
          if (args.length !== 2) throw new Error(`Satır ${lineNum}: ${opcode} için 2 parametre gerekir (${opcode} [Rd], Rs).`);
          const addrReg = parseBracketReg(args[0], lineNum);
          const valReg = parseRegister(args[1], true, lineNum);
          partial = { pc, sourceLine: lineNum, rawText: noComment, opcode, rs1: addrReg, rs2: valReg };
          break;
        }
        case 'ADD':
        case 'SUB':
        case 'MUL':
        case 'FMA': {
          if (args.length !== 3) throw new Error(`Satır ${lineNum}: ${opcode} için 3 parametre gerekir (${opcode} Rd, Rs1, Rs2).`);
          const rd = parseRegister(args[0], false, lineNum) as number;
          const rs1 = parseRegister(args[1], true, lineNum);
          const rs2 = parseRegister(args[2], true, lineNum);
          partial = { pc, sourceLine: lineNum, rawText: noComment, opcode, rd, rs1, rs2 };
          break;
        }
        case 'SYNC':
        case 'HALT': {
          if (args.length !== 0) throw new Error(`Satır ${lineNum}: ${opcode} parametre almaz.`);
          partial = { pc, sourceLine: lineNum, rawText: noComment, opcode };
          break;
        }
      }

      const encoded = encodeInstruction16(partial);
      instructions.push({ ...partial, ...encoded });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  return { instructions, errors };
}
