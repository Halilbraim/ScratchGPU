/**
 * ScratchGPU Cycle-Accurate SIMT Engine (8-Core GPU Simülatörü)
 *
 * Tek 1 Kontrol Birimi (CU / Megafonlu Şef), 8 çekirdeğe (Core 0..7)
 * aynı komutu aynı saat vuruşunda yayınlar.
 * Global Bellek (VRAM) ve Shared Bellek erişimleri gerçek saat vuruşu (cycle)
 * beklemeleri (MEM STALL) üretir.
 */

import {
  getInstructionLatency,
  GLOBAL_MEM_SIZE,
  Instruction,
  LATENCY_PROFILES,
  LatencyProfile,
  NUM_CORES,
  NUM_REGISTERS,
  OperandReg,
  SHARED_MEM_SIZE
} from './isa';

export interface CoreState {
  tid: number;
  regs: number[];
  lastWrittenReg: number | null;
}

export type GpuStatus = 'READY' | 'EXECUTING' | 'MEM_STALL' | 'HALTED' | 'ERROR';

export interface MemAccessHighlight {
  space: 'global' | 'shared';
  mode: 'read' | 'write';
  addresses: number[];
}

export interface GpuSnapshot {
  cycle: number;
  pc: number;
  status: GpuStatus;
  stallRemaining: number;
  stallTotal: number;
  currentInstruction: Instruction | null;
  cores: CoreState[];
  sharedMem: number[];
  globalMem: number[];
  lastMemAccess: MemAccessHighlight | null;
  stats: {
    instructionsExecuted: number;
    aluOpsTotal: number;       // 8 çekirdek * ALU komutu
    globalReads: number;
    globalWrites: number;
    sharedReads: number;
    sharedWrites: number;
    stallCycles: number;
    estimatedCpuCycles: number; // Aynı işi tek çekirdekli CPU yapsaydı harcayacağı cycle
  };
  logs: string[];
}

export class ScratchGpuEngine {
  private program: Instruction[] = [];
  private initialGlobalMem: number[] = new Array(GLOBAL_MEM_SIZE).fill(0);
  private latencyProfile: LatencyProfile = LATENCY_PROFILES.edu;

  private cycle = 0;
  private pc = 0;
  private status: GpuStatus = 'READY';
  private stallRemaining = 0;
  private stallTotal = 0;
  private pendingInst: Instruction | null = null;

  private cores: CoreState[] = [];
  private sharedMem: number[] = new Array(SHARED_MEM_SIZE).fill(0);
  private globalMem: number[] = new Array(GLOBAL_MEM_SIZE).fill(0);
  private lastMemAccess: MemAccessHighlight | null = null;

  private instructionsExecuted = 0;
  private aluOpsTotal = 0;
  private globalReads = 0;
  private globalWrites = 0;
  private sharedReads = 0;
  private sharedWrites = 0;
  private stallCycles = 0;
  private estimatedCpuCycles = 0;
  private logs: string[] = [];

  constructor() {
    this.reset();
  }

  public setLatencyProfile(profileId: 'edu' | 'real'): void {
    this.latencyProfile = LATENCY_PROFILES[profileId];
  }

  public getLatencyProfile(): LatencyProfile {
    return this.latencyProfile;
  }

  public loadProgram(instructions: Instruction[], globalMemInit?: Record<number, number>): void {
    this.program = instructions;
    this.initialGlobalMem = new Array(GLOBAL_MEM_SIZE).fill(0);
    if (globalMemInit) {
      for (const [addrStr, val] of Object.entries(globalMemInit)) {
        const addr = Number(addrStr);
        if (addr >= 0 && addr < GLOBAL_MEM_SIZE) {
          this.initialGlobalMem[addr] = val;
        }
      }
    }
    this.reset();
  }

  public reset(): void {
    this.cycle = 0;
    this.pc = 0;
    this.status = this.program.length > 0 ? 'READY' : 'HALTED';
    this.stallRemaining = 0;
    this.stallTotal = 0;
    this.pendingInst = null;

    this.cores = Array.from({ length: NUM_CORES }, (_, tid) => ({
      tid,
      regs: new Array(NUM_REGISTERS).fill(0),
      lastWrittenReg: null
    }));

    this.sharedMem = new Array(SHARED_MEM_SIZE).fill(0);
    this.globalMem = [...this.initialGlobalMem];
    this.lastMemAccess = null;

    this.instructionsExecuted = 0;
    this.aluOpsTotal = 0;
    this.globalReads = 0;
    this.globalWrites = 0;
    this.sharedReads = 0;
    this.sharedWrites = 0;
    this.stallCycles = 0;
    this.estimatedCpuCycles = 0;
    this.logs = [
      `ScratchGPU sıfırlandı — ${NUM_CORES} çekirdek hazır (${this.latencyProfile.label}).`
    ];
  }

  private readReg(core: CoreState, reg: OperandReg): number {
    if (reg === 'TID') return core.tid;
    return core.regs[reg];
  }

  private clearHighlights(): void {
    for (const c of this.cores) c.lastWrittenReg = null;
    this.lastMemAccess = null;
  }

  /**
   * 1 Saat Vuruşu (1 Clock Cycle) ilerletir.
   */
  public stepCycle(): GpuSnapshot {
    if (this.status === 'HALTED' || this.status === 'ERROR') {
      return this.getSnapshot();
    }

    this.cycle++;

    // Eğer bellek bekleme (STALL) durumundaysak geri say
    if (this.stallRemaining > 0 && this.pendingInst) {
      this.stallRemaining--;
      this.stallCycles++;

      if (this.stallRemaining === 0) {
        // Bellek verisi ulaştı — komutu 8 çekirdekte tamamla!
        const inst = this.pendingInst;
        this.pendingInst = null;
        this.stallTotal = 0;
        this.commitInstruction(inst);
      } else {
        this.status = 'MEM_STALL';
      }
      return this.getSnapshot();
    }

    // Yeni komutu Fetch et
    if (this.pc >= this.program.length) {
      this.status = 'HALTED';
      this.pushLog(`[Cycle ${this.cycle}] Program sonuna ulaşıldı (HALT).`);
      return this.getSnapshot();
    }

    const inst = this.program[this.pc];
    const latency = getInstructionLatency(inst.opcode, this.latencyProfile);

    if (latency > 1) {
      // Bellek erişimi başladı -> latency - 1 cycle daha bekle
      this.clearHighlights();
      this.pendingInst = inst;
      this.stallTotal = latency;
      this.stallRemaining = latency - 1;
      this.stallCycles++;
      this.status = 'MEM_STALL';
      const targetName =
        inst.opcode === 'LOAD_G' || inst.opcode === 'STORE_G'
          ? 'Global Bellek (VRAM)'
          : 'Shared Bellek (Ortak Masa)';
      this.pushLog(
        `[Cycle ${this.cycle}] PC=${inst.pc} (${inst.opcode}) -> ${targetName} erişimi başladı (${latency} cycle gecikme)...`
      );
      return this.getSnapshot();
    }

    // 1 cycle'lık anında komut (Register / ALU / SYNC / HALT)
    this.commitInstruction(inst);
    return this.getSnapshot();
  }

  /**
   * Mevcut komut bitene kadar (bellek beklemesi dahil) tek seferde ilerler.
   */
  public stepInstruction(): GpuSnapshot {
    if (this.status === 'HALTED' || this.status === 'ERROR') {
      return this.getSnapshot();
    }
    const startExecuted = this.instructionsExecuted;
    let snap = this.getSnapshot();
    let guard = 0;
    while (
      this.instructionsExecuted === startExecuted &&
      snap.status !== 'HALTED' &&
      snap.status !== 'ERROR' &&
      guard < 1000
    ) {
      snap = this.stepCycle();
      guard++;
    }
    return snap;
  }

  private commitInstruction(inst: Instruction): void {
    this.clearHighlights();
    const latency = getInstructionLatency(inst.opcode, this.latencyProfile);

    // Tek çekirdekli CPU aynı 8 işi sırayla yapsaydı harcayacağı tahmini saat vuruşu:
    if (inst.opcode !== 'SYNC' && inst.opcode !== 'HALT') {
      this.estimatedCpuCycles += latency * NUM_CORES;
    } else if (inst.opcode === 'HALT') {
      this.estimatedCpuCycles += 1;
    }

    switch (inst.opcode) {
      case 'MOVI': {
        const rd = inst.rd!;
        const imm = inst.imm!;
        for (const core of this.cores) {
          core.regs[rd] = imm;
          core.lastWrittenReg = rd;
        }
        this.pushLog(`[Cycle ${this.cycle}] SIMT MOVI: Tüm 8 çekirdek R${rd} = ${imm} yükledi.`);
        break;
      }
      case 'ADD':
      case 'SUB':
      case 'MUL':
      case 'FMA': {
        const rd = inst.rd!;
        const rs1 = inst.rs1!;
        const rs2 = inst.rs2!;
        for (const core of this.cores) {
          const a = this.readReg(core, rs1);
          const b = this.readReg(core, rs2);
          let res = 0;
          if (inst.opcode === 'ADD') res = a + b;
          else if (inst.opcode === 'SUB') res = a - b;
          else if (inst.opcode === 'MUL') res = a * b;
          else if (inst.opcode === 'FMA') res = a * b + core.regs[rd];
          core.regs[rd] = Number(res.toFixed(4));
          core.lastWrittenReg = rd;
        }
        this.aluOpsTotal += NUM_CORES;
        this.pushLog(
          `[Cycle ${this.cycle}] SIMT ${inst.opcode}: 8 ALU aynı anda hesapladı -> R${rd} güncellendi.`
        );
        break;
      }
      case 'LOAD_G': {
        const rd = inst.rd!;
        const rs1 = inst.rs1!;
        const addrs: number[] = [];
        for (const core of this.cores) {
          const addr = Math.trunc(this.readReg(core, rs1));
          if (addr < 0 || addr >= GLOBAL_MEM_SIZE) {
            this.status = 'ERROR';
            this.pushLog(`HATA: Core ${core.tid} geçersiz Global adres [${addr}] okumaya çalıştı!`);
            return;
          }
          core.regs[rd] = this.globalMem[addr];
          core.lastWrittenReg = rd;
          addrs.push(addr);
        }
        this.globalReads += NUM_CORES;
        this.lastMemAccess = { space: 'global', mode: 'read', addresses: addrs };
        this.pushLog(
          `[Cycle ${this.cycle}] LOAD_G tamamlandı: VRAM [${Math.min(...addrs)}..${Math.max(...addrs)}] -> R${rd}.`
        );
        break;
      }
      case 'STORE_G': {
        const rs1 = inst.rs1!;
        const rs2 = inst.rs2!;
        const addrs: number[] = [];
        for (const core of this.cores) {
          const addr = Math.trunc(this.readReg(core, rs1));
          const val = this.readReg(core, rs2);
          if (addr < 0 || addr >= GLOBAL_MEM_SIZE) {
            this.status = 'ERROR';
            this.pushLog(`HATA: Core ${core.tid} geçersiz Global adres [${addr}] yazmaya çalıştı!`);
            return;
          }
          this.globalMem[addr] = val;
          addrs.push(addr);
        }
        this.globalWrites += NUM_CORES;
        this.lastMemAccess = { space: 'global', mode: 'write', addresses: addrs };
        this.pushLog(
          `[Cycle ${this.cycle}] STORE_G tamamlandı: VRAM [${Math.min(...addrs)}..${Math.max(...addrs)}] yazıldı.`
        );
        break;
      }
      case 'LOAD_S': {
        const rd = inst.rd!;
        const rs1 = inst.rs1!;
        const addrs: number[] = [];
        for (const core of this.cores) {
          const addr = Math.trunc(this.readReg(core, rs1));
          if (addr < 0 || addr >= SHARED_MEM_SIZE) {
            this.status = 'ERROR';
            this.pushLog(`HATA: Core ${core.tid} geçersiz Shared adres [${addr}] okumaya çalıştı!`);
            return;
          }
          core.regs[rd] = this.sharedMem[addr];
          core.lastWrittenReg = rd;
          addrs.push(addr);
        }
        this.sharedReads += NUM_CORES;
        this.lastMemAccess = { space: 'shared', mode: 'read', addresses: addrs };
        this.pushLog(
          `[Cycle ${this.cycle}] LOAD_S tamamlandı: Ortak Masa [${Math.min(...addrs)}..${Math.max(...addrs)}] -> R${rd}.`
        );
        break;
      }
      case 'STORE_S': {
        const rs1 = inst.rs1!;
        const rs2 = inst.rs2!;
        const addrs: number[] = [];
        for (const core of this.cores) {
          const addr = Math.trunc(this.readReg(core, rs1));
          const val = this.readReg(core, rs2);
          if (addr < 0 || addr >= SHARED_MEM_SIZE) {
            this.status = 'ERROR';
            this.pushLog(`HATA: Core ${core.tid} geçersiz Shared adres [${addr}] yazmaya çalıştı!`);
            return;
          }
          this.sharedMem[addr] = val;
          addrs.push(addr);
        }
        this.sharedWrites += NUM_CORES;
        this.lastMemAccess = { space: 'shared', mode: 'write', addresses: addrs };
        this.pushLog(
          `[Cycle ${this.cycle}] STORE_S tamamlandı: Ortak Masa [${Math.min(...addrs)}..${Math.max(...addrs)}] yazıldı.`
        );
        break;
      }
      case 'SYNC': {
        this.pushLog(
          `[Cycle ${this.cycle}] SYNC (Bariyer): Tüm 8 çekirdek Ortak Masa için senkronize edildi.`
        );
        break;
      }
      case 'HALT': {
        this.instructionsExecuted++;
        this.status = 'HALTED';
        const speedup = this.cycle > 0 ? (this.estimatedCpuCycles / this.cycle).toFixed(2) : '1.00';
        this.pushLog(
          `[Cycle ${this.cycle}] HALT — Tamamlandı! Tahmini Tek Çekirdek CPU: ${this.estimatedCpuCycles} cycle -> ScratchGPU: ${this.cycle} cycle (${speedup}x hızlanma!).`
        );
        return;
      }
    }

    this.instructionsExecuted++;
    this.pc++;
    this.status = this.pc >= this.program.length ? 'HALTED' : 'EXECUTING';
  }

  private pushLog(msg: string): void {
    this.logs.unshift(msg);
    if (this.logs.length > 40) this.logs.pop();
  }

  public getSnapshot(): GpuSnapshot {
    const activeInst =
      this.pendingInst ?? (this.pc < this.program.length ? this.program[this.pc] : null);
    return {
      cycle: this.cycle,
      pc: this.pc,
      status: this.status,
      stallRemaining: this.stallRemaining,
      stallTotal: this.stallTotal,
      currentInstruction: activeInst,
      cores: this.cores.map((c) => ({
        tid: c.tid,
        regs: [...c.regs],
        lastWrittenReg: c.lastWrittenReg
      })),
      sharedMem: [...this.sharedMem],
      globalMem: [...this.globalMem],
      lastMemAccess: this.lastMemAccess
        ? { ...this.lastMemAccess, addresses: [...this.lastMemAccess.addresses] }
        : null,
      stats: {
        instructionsExecuted: this.instructionsExecuted,
        aluOpsTotal: this.aluOpsTotal,
        globalReads: this.globalReads,
        globalWrites: this.globalWrites,
        sharedReads: this.sharedReads,
        sharedWrites: this.sharedWrites,
        stallCycles: this.stallCycles,
        estimatedCpuCycles: this.estimatedCpuCycles
      },
      logs: [...this.logs]
    };
  }
}
