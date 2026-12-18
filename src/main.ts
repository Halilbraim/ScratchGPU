import './style.css';
import { assemble } from './assembler';
import { GPU_EXAMPLES, GpuExample, MemRegion } from './examples';
import { GpuSnapshot, ScratchGpuEngine } from './gpuEngine';
import { Instruction } from './isa';

// ============================================================================
// MOD GEÇİŞİ (Sade Görünüm <-> Uzman Kokpiti)
// ============================================================================
const btnModeSimple = document.getElementById('mode-simple') as HTMLButtonElement;
const btnModeExpert = document.getElementById('mode-expert') as HTMLButtonElement;
const simpleView = document.getElementById('simple-view') as HTMLElement;
const expertView = document.getElementById('expert-view') as HTMLDivElement;

btnModeSimple.addEventListener('click', () => {
  btnModeSimple.classList.add('active');
  btnModeExpert.classList.remove('active');
  simpleView.classList.remove('hidden');
  expertView.classList.add('hidden');
});

btnModeExpert.addEventListener('click', () => {
  btnModeExpert.classList.add('active');
  btnModeSimple.classList.remove('active');
  expertView.classList.remove('hidden');
  simpleView.classList.add('hidden');
});

// ============================================================================
// 1) SADE GÖRÜNÜM — CPU vs GPU CANLI YARIŞI
// ============================================================================
type RaceMode = 'add' | 'ai' | 'ifelse';

interface RaceItem {
  id: number;
  expr: string;
  result: number;
  group: 'A' | 'B'; // if-else modunda pozitif (A) vs negatif (B)
  ruleText?: string;
}

const RACE_DATA: Record<RaceMode, { title: string; gpuTurns: number; items: RaceItem[] }> = {
  add: {
    title: '8 Sayıyı Topla (A + B)',
    gpuTurns: 1,
    items: [
      { id: 0, expr: '10 + 5', result: 15, group: 'A' },
      { id: 1, expr: '20 + 4', result: 24, group: 'A' },
      { id: 2, expr: '30 + 3', result: 33, group: 'A' },
      { id: 3, expr: '40 + 2', result: 42, group: 'A' },
      { id: 4, expr: '50 + 1', result: 51, group: 'A' },
      { id: 5, expr: '60 + 9', result: 69, group: 'A' },
      { id: 6, expr: '70 + 8', result: 78, group: 'A' },
      { id: 7, expr: '80 + 7', result: 87, group: 'A' }
    ]
  },
  ai: {
    title: 'Yapay Zeka Nöronu (w × x + b)',
    gpuTurns: 1,
    items: [
      { id: 0, expr: '10 × 2 + 1', result: 21, group: 'A' },
      { id: 1, expr: '5 × 3 + 1', result: 16, group: 'A' },
      { id: 2, expr: '2 × 4 + 2', result: 10, group: 'A' },
      { id: 3, expr: '3 × 5 + 0', result: 15, group: 'A' },
      { id: 4, expr: '9 × 1 + 3', result: 12, group: 'A' },
      { id: 5, expr: '4 × 6 + 1', result: 25, group: 'A' },
      { id: 6, expr: '2 × 7 + 2', result: 16, group: 'A' },
      { id: 7, expr: '5 × 8 + 4', result: 44, group: 'A' }
    ]
  },
  ifelse: {
    title: 'if-else Tuzağı (Pozitif → ×2, Negatif → +5)',
    gpuTurns: 2,
    items: [
      { id: 0, expr: '5 × 2', result: 10, group: 'A', ruleText: 'Pozitif (×2)' },
      { id: 1, expr: '-2 + 5', result: 3, group: 'B', ruleText: 'Negatif (+5)' },
      { id: 2, expr: '8 × 2', result: 16, group: 'A', ruleText: 'Pozitif (×2)' },
      { id: 3, expr: '-4 + 5', result: 1, group: 'B', ruleText: 'Negatif (+5)' },
      { id: 4, expr: '6 × 2', result: 12, group: 'A', ruleText: 'Pozitif (×2)' },
      { id: 5, expr: '-1 + 5', result: 4, group: 'B', ruleText: 'Negatif (+5)' },
      { id: 6, expr: '9 × 2', result: 18, group: 'A', ruleText: 'Pozitif (×2)' },
      { id: 7, expr: '-3 + 5', result: 2, group: 'B', ruleText: 'Negatif (+5)' }
    ]
  }
};

const raceTabs = Array.from(document.querySelectorAll('.race-tab')) as HTMLButtonElement[];
const btnRaceStart = document.getElementById('race-start') as HTMLButtonElement;
const btnRaceStep = document.getElementById('race-step') as HTMLButtonElement;
const btnRaceReset = document.getElementById('race-reset') as HTMLButtonElement;
const raceBanner = document.getElementById('race-banner') as HTMLElement;
const raceBannerTitle = document.getElementById('race-banner-title') as HTMLElement;
const raceBannerDesc = document.getElementById('race-banner-desc') as HTMLElement;

const cpuTurnPill = document.getElementById('cpu-turn-pill') as HTMLDivElement;
const gpuTurnPill = document.getElementById('gpu-turn-pill') as HTMLDivElement;
const cpuProgress = document.getElementById('cpu-progress') as HTMLDivElement;
const gpuProgress = document.getElementById('gpu-progress') as HTMLDivElement;
const cpuChefMsg = document.getElementById('cpu-chef-msg') as HTMLDivElement;
const gpuChefMsg = document.getElementById('gpu-chef-msg') as HTMLDivElement;
const cpuSlotsEl = document.getElementById('cpu-slots') as HTMLDivElement;
const gpuSlotsEl = document.getElementById('gpu-slots') as HTMLDivElement;

let currentRace: RaceMode = 'add';
let raceTurn = 0; // 0..8
let raceTimer: number | null = null;

function stopRaceTimer(): void {
  if (raceTimer !== null) {
    window.clearInterval(raceTimer);
    raceTimer = null;
  }
  btnRaceStart.textContent = '▶ Yarışı Başlat';
}

function renderRace(): void {
  const cfg = RACE_DATA[currentRace];
  const cpuDone = Math.min(raceTurn, 8);
  const gpuDoneTurns = Math.min(raceTurn, cfg.gpuTurns);

  cpuTurnPill.textContent = `Tur: ${cpuDone} / 8`;
  gpuTurnPill.textContent = `Tur: ${gpuDoneTurns} / ${cfg.gpuTurns}`;

  cpuProgress.style.width = `${(cpuDone / 8) * 100}%`;
  gpuProgress.style.width = `${(gpuDoneTurns / cfg.gpuTurns) * 100}%`;

  // Üst özet banner
  raceBanner.classList.toggle('win', raceTurn >= 8);
  if (raceTurn === 0) {
    raceBannerTitle.textContent = `Görev: ${cfg.title}`;
    raceBannerDesc.textContent = '— "▶ Yarışı Başlat" veya "⏭ 1 Tur İlerle" tuşuna bas!';
  } else if (raceTurn < 8) {
    if (currentRace === 'ifelse' && raceTurn === 1) {
      raceBannerTitle.textContent = '⚡ 1. Tur (Warp Divergence!):';
      raceBannerDesc.textContent =
        'GPU Şefi önce sadece POZİTİF çıraklara "×2" dedi — negatif çıraklar uyudu! CPU ise hâlâ 1. kutuda.';
    } else if (currentRace === 'ifelse' && raceTurn === 2) {
      raceBannerTitle.textContent = '✅ GPU 2. Turda BİTİRDİ!';
      raceBannerDesc.textContent =
        'Şef bu kez NEGATİF çıraklara "+5" dedi ve GPU bitti! CPU hâlâ 2/8 kutuda uğraşıyor...';
    } else {
      raceBannerTitle.textContent = `⚡ GPU ${cfg.gpuTurns}. turda ÇOKTAN BİTİRDİ!`;
      raceBannerDesc.textContent = `CPU hâlâ ${cpuDone}. kutuyu tek tek hesaplıyor (${8 - cpuDone} kutu daha kaldı)...`;
    }
  } else {
    if (currentRace === 'ifelse') {
      raceBannerTitle.textContent = '🏁 YARIŞ BİTTİ — CPU: 8 Tur vs GPU: 2 Tur (4× Hızlanma)!';
      raceBannerDesc.textContent =
        'if-else yüzünden GPU 1 tur yerine 2 tur harcadı (hızı yarıya düştü), ama yine de CPU’dan 4 kat hızlı!';
    } else {
      raceBannerTitle.textContent = '🏁 YARIŞ BİTTİ — CPU: 8 Tur vs ScratchGPU: 1 Tur (8× Hızlanma)!';
      raceBannerDesc.textContent =
        'Tek megafonla 8 çırak aynı anda çalıştığı için GPU, CPU’nun 8 turda yaptığı işi 1 turda bitirdi!';
    }
  }

  // CPU Şef mesajı
  if (raceTurn === 0) {
    cpuChefMsg.textContent = '⏳ Usta hazır — başlamayı bekliyor...';
  } else if (raceTurn <= 8) {
    const it = cfg.items[raceTurn - 1];
    cpuChefMsg.textContent = `🔨 Usta şu an ${raceTurn}. kutuyu yapıyor: ${it.expr} = ${it.result}`;
  }

  // GPU Şef mesajı
  if (raceTurn === 0) {
    gpuChefMsg.textContent = '📢 Şef hazır — megafonla emir verecek...';
  } else if (currentRace === 'ifelse') {
    if (raceTurn === 1) {
      gpuChefMsg.textContent = '📢 1. TUR EMİR: "Sadece POZİTİFLER ×2 yapsın, diğerleri UYUSUN!" [1,0,1,0,1,0,1,0]';
    } else {
      gpuChefMsg.textContent = '✅ 2. TURDA BİTTİ! "Şimdi NEGATİFLER +5 yapsın!" [0,1,0,1,0,1,0,1]';
    }
  } else {
    gpuChefMsg.textContent =
      currentRace === 'add'
        ? '✅ 1. TURDA BİTTİ! Şef: "8 çırak aynı anda toplasın!" (Hepsi bitti!)'
        : '✅ 1. TURDA BİTTİ! Şef: "8 nöron aynı anda çarpıp toplasın (FMA)!"';
  }

  // CPU Kutuları
  cpuSlotsEl.innerHTML = cfg.items
    .map((it, idx) => {
      const isDone = idx < cpuDone;
      const isActive = idx === cpuDone - 1 && raceTurn < 8;
      const cls = isActive ? 'active' : isDone ? 'done' : '';
      return `<div class="slot-card ${cls}">
        <div class="slot-top">
          <span>Kutu ${idx}</span>
          <span>${isDone ? '✓ Bitti' : 'Bekliyor'}</span>
        </div>
        <div class="slot-math mono">${it.expr} = <span class="slot-result">${isDone ? it.result : '?'}</span></div>
      </div>`;
    })
    .join('');

  // GPU Kutuları (8 Çırak)
  gpuSlotsEl.innerHTML = cfg.items
    .map((it) => {
      let stateText = 'Bekliyor';
      let cls = '';
      let showResult = false;

      if (raceTurn > 0) {
        if (currentRace === 'ifelse') {
          if (raceTurn === 1) {
            if (it.group === 'A') {
              cls = 'active-gpu';
              stateText = '⚡ Çalışıyor!';
              showResult = true;
            } else {
              cls = 'sleeping';
              stateText = '💤 Uyuyor (Maske=0)';
              showResult = false;
            }
          } else {
            cls = 'done';
            stateText = '✓ Bitti';
            showResult = true;
          }
        } else {
          cls = raceTurn === 1 ? 'active-gpu' : 'done';
          stateText = '✓ 1. Turda Bitti!';
          showResult = true;
        }
      }

      return `<div class="slot-card ${cls}">
        <div class="slot-top">
          <span>Çırak ${it.id} (TID=${it.id})</span>
          <span>${stateText}</span>
        </div>
        <div class="slot-math mono">${it.expr} = <span class="slot-result">${showResult ? it.result : '?'}</span></div>
      </div>`;
    })
    .join('');
}

function stepRace(): void {
  if (raceTurn >= 8) {
    stopRaceTimer();
    return;
  }
  raceTurn++;
  renderRace();
  if (raceTurn >= 8) stopRaceTimer();
}

for (const tab of raceTabs) {
  tab.addEventListener('click', () => {
    stopRaceTimer();
    for (const t of raceTabs) t.classList.remove('active');
    tab.classList.add('active');
    currentRace = tab.dataset.race as RaceMode;
    raceTurn = 0;
    renderRace();
  });
}

btnRaceStart.addEventListener('click', () => {
  if (raceTimer !== null) {
    stopRaceTimer();
    return;
  }
  if (raceTurn >= 8) raceTurn = 0;
  btnRaceStart.textContent = '⏸ Durdur';
  stepRace();
  raceTimer = window.setInterval(stepRace, 700);
});

btnRaceStep.addEventListener('click', () => {
  stopRaceTimer();
  stepRace();
});

btnRaceReset.addEventListener('click', () => {
  stopRaceTimer();
  raceTurn = 0;
  renderRace();
});

renderRace();

// ============================================================================
// 2) UZMAN KOKPİTİ — 16-BİT ASSEMBLY & BELLEK SİMÜLATÖRÜ
// ============================================================================
const engine = new ScratchGpuEngine();

const presetSelect = document.getElementById('preset-select') as HTMLSelectElement;
const latencySelect = document.getElementById('latency-select') as HTMLSelectElement;
const btnStepInst = document.getElementById('btn-step-inst') as HTMLButtonElement;
const btnStepCycle = document.getElementById('btn-step-cycle') as HTMLButtonElement;
const btnRun = document.getElementById('btn-run') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const btnAssemble = document.getElementById('btn-assemble') as HTMLButtonElement;

const tabSteps = document.getElementById('tab-steps') as HTMLButtonElement;
const tabEdit = document.getElementById('tab-edit') as HTMLButtonElement;
const viewSteps = document.getElementById('view-steps') as HTMLDivElement;
const viewEdit = document.getElementById('view-edit') as HTMLDivElement;

const codeEditor = document.getElementById('code-editor') as HTMLTextAreaElement;
const errorBox = document.getElementById('error-box') as HTMLDivElement;
const programList = document.getElementById('program-list') as HTMLDivElement;

const narratorBar = document.getElementById('narrator-bar') as HTMLElement;
const narratorBadge = document.getElementById('narrator-badge') as HTMLSpanElement;
const narratorTitle = document.getElementById('narrator-title') as HTMLDivElement;
const narratorSub = document.getElementById('narrator-sub') as HTMLDivElement;

const kpiCycle = document.getElementById('kpi-cycle') as HTMLSpanElement;
const kpiSpeedup = document.getElementById('kpi-speedup') as HTMLSpanElement;
const kpiBinary = document.getElementById('kpi-binary') as HTMLSpanElement;

const chipStatusPill = document.getElementById('chip-status-pill') as HTMLSpanElement;
const cuBanner = document.getElementById('cu-banner') as HTMLDivElement;
const cuBroadcast = document.getElementById('cu-broadcast') as HTMLDivElement;
const stallBarWrap = document.getElementById('stall-bar-wrap') as HTMLDivElement;
const stallBarFill = document.getElementById('stall-bar-fill') as HTMLDivElement;
const coresGrid = document.getElementById('cores-grid') as HTMLDivElement;

const globalRegionsEl = document.getElementById('global-regions') as HTMLDivElement;
const sharedRegionsEl = document.getElementById('shared-regions') as HTMLDivElement;
const globalLatBadge = document.getElementById('global-lat-badge') as HTMLSpanElement;
const sharedLatBadge = document.getElementById('shared-lat-badge') as HTMLSpanElement;
const perfCpuLine = document.getElementById('perf-cpu-line') as HTMLDivElement;
const perfOpsLine = document.getElementById('perf-ops-line') as HTMLDivElement;

let currentExample: GpuExample = GPU_EXAMPLES[0];
let compiledProgram: Instruction[] = [];
let runTimer: number | null = null;

function explainInstructionTr(inst: Instruction): string {
  switch (inst.opcode) {
    case 'MOVI': return `Tüm 8 çırağın R${inst.rd} cebine ${inst.imm} koyar.`;
    case 'ADD':
      return inst.rs2 === 'TID' || inst.rs1 === 'TID'
        ? `Her çırak kendi TID numarasını ekler → R${inst.rd}.`
        : `8 çırak AYNI ANDA R${inst.rs1} + R${inst.rs2} → R${inst.rd} toplar!`;
    case 'SUB': return `8 çırak aynı anda R${inst.rs1} − R${inst.rs2} → R${inst.rd}.`;
    case 'MUL': return `8 çırak aynı anda R${inst.rs1} × R${inst.rs2} → R${inst.rd}.`;
    case 'FMA': return `AI FMA: 8 çırak tek vuruşta (R${inst.rs1} × R${inst.rs2}) + R${inst.rd} hesaplar!`;
    case 'LOAD_G': return `Ana Depo'dan (VRAM) R${inst.rd} cebine okur.`;
    case 'STORE_G': return `Sonucu Ana Depo'ya (VRAM) yazar.`;
    case 'LOAD_S': return `Hızlı Ortak Masadan (Shared) R${inst.rd} cebine okur.`;
    case 'STORE_S': return `Hızlı Ortak Masaya (Shared) yazar.`;
    case 'SYNC': return `BARİYER: Tüm 8 çırak eşitlenir.`;
    case 'HALT': return `Program bitti!`;
  }
}

function stopAutoRun(): void {
  if (runTimer !== null) {
    window.clearInterval(runTimer);
    runTimer = null;
  }
  btnRun.textContent = '▶ Otomatik';
}

function compileAndLoad(): void {
  stopAutoRun();
  const res = assemble(codeEditor.value);
  if (res.errors.length > 0) {
    errorBox.textContent = res.errors.join('\n');
    errorBox.classList.remove('hidden');
    return;
  }
  errorBox.classList.add('hidden');
  compiledProgram = res.instructions;
  engine.loadProgram(compiledProgram, currentExample.globalMemInit);
  renderExpert(engine.getSnapshot());
}

function selectPreset(id: string): void {
  const found = GPU_EXAMPLES.find((e) => e.id === id) ?? GPU_EXAMPLES[0];
  currentExample = found;
  codeEditor.value = found.code;
  compileAndLoad();
}

function renderRegions(
  container: HTMLDivElement,
  mem: number[],
  regions: MemRegion[],
  activeAddrs: Set<number>,
  mode: 'read' | 'write' | null,
  emptyFallbackText: string
): void {
  if (regions.length === 0) {
    container.innerHTML = `<p class="muted" style="font-size:11.5px;padding:4px 0;">${emptyFallbackText}</p>`;
    return;
  }
  container.innerHTML = regions
    .map((reg) => {
      const cells: string[] = [];
      for (let addr = reg.start; addr <= reg.end; addr++) {
        const val = mem[addr] ?? 0;
        const hl = activeAddrs.has(addr) ? (mode === 'write' ? 'hl-write' : 'hl-read') : '';
        const empty = val === 0 && !hl ? 'empty' : '';
        cells.push(`<div class="mem-cell mono ${empty} ${hl}">
          <span class="m-addr">[${addr}]</span>
          <span class="m-val">${val}</span>
        </div>`);
      }
      return `<div class="region-box">
        <div class="region-label">${escapeHtml(reg.label)}</div>
        <div class="mem-row-grid">${cells.join('')}</div>
      </div>`;
    })
    .join('');
}

function renderExpert(snap: GpuSnapshot): void {
  const speedup =
    snap.cycle > 0 && snap.stats.estimatedCpuCycles > 0
      ? (snap.stats.estimatedCpuCycles / snap.cycle).toFixed(2)
      : '1.00';

  narratorBar.classList.remove('stall', 'halted');
  if (snap.status === 'READY') {
    narratorBadge.textContent = 'HAZIR';
    narratorTitle.textContent = 'Başlamak için "⏭ +1 Komut" tuşuna bas!';
    narratorSub.textContent = currentExample.goalText;
  } else if (snap.status === 'MEM_STALL' && snap.currentInstruction) {
    narratorBar.classList.add('stall');
    narratorBadge.textContent = `BEKLİYOR (${snap.stallRemaining})`;
    narratorTitle.textContent = `⏳ Depo bekleniyor: ${snap.currentInstruction.rawText}`;
    narratorSub.textContent = explainInstructionTr(snap.currentInstruction);
  } else if (snap.status === 'HALTED') {
    narratorBar.classList.add('halted');
    narratorBadge.textContent = 'BİTTİ ✓';
    narratorTitle.textContent = `✅ CPU ~${snap.stats.estimatedCpuCycles} cyc → ScratchGPU ${snap.cycle} cyc (${speedup}× hızlanma!)`;
    narratorSub.textContent = 'Sağdaki sonuç kutularında cevaplar hazır.';
  } else if (snap.currentInstruction) {
    narratorBadge.textContent = `ADIM ${snap.pc}/${compiledProgram.length}`;
    narratorTitle.textContent = `Sıradaki: ${snap.currentInstruction.rawText}`;
    narratorSub.textContent = explainInstructionTr(snap.currentInstruction);
  }

  kpiCycle.textContent = String(snap.cycle);
  kpiSpeedup.textContent = `${speedup}×`;
  kpiBinary.textContent = snap.currentInstruction ? snap.currentInstruction.binaryFormatted : '1010 000 000 000 000';

  programList.innerHTML = compiledProgram
    .map((inst) => {
      const isActive = snap.currentInstruction?.pc === inst.pc && snap.status !== 'HALTED';
      const isDone = inst.pc < snap.pc || snap.status === 'HALTED';
      return `<div class="step-row ${isActive ? 'active' : isDone ? 'done' : ''}">
        <div class="step-top">
          <span class="step-code mono">${escapeHtml(inst.rawText)}</span>
          <span class="step-pc mono">PC ${inst.pc}</span>
        </div>
        <div class="step-explain">${escapeHtml(explainInstructionTr(inst))}</div>
      </div>`;
    })
    .join('');

  chipStatusPill.className = 'pill';
  chipStatusPill.textContent = snap.status === 'HALTED' ? 'TAMAMLANDI ✓' : snap.status === 'MEM_STALL' ? 'BEKLİYOR' : 'AKTİF';
  chipStatusPill.classList.add(snap.status === 'HALTED' ? 'pill-halt' : snap.status === 'MEM_STALL' ? 'pill-stall' : 'pill-exec');

  cuBanner.classList.toggle('stall', snap.status === 'MEM_STALL');
  cuBroadcast.textContent = snap.currentInstruction ? snap.currentInstruction.rawText : 'Tamamlandı';
  stallBarWrap.classList.toggle('hidden', snap.status !== 'MEM_STALL');
  if (snap.status === 'MEM_STALL' && snap.stallTotal > 0) {
    stallBarFill.style.width = `${((snap.stallTotal - snap.stallRemaining) / snap.stallTotal) * 100}%`;
  }

  coresGrid.innerHTML = snap.cores
    .map((core) => {
      const regsHtml = core.regs
        .map((val, idx) => {
          const written = core.lastWrittenReg === idx;
          const empty = val === 0 && !written ? 'empty' : '';
          return `<div class="reg-cell mono ${empty} ${written ? 'written' : ''}">
            <span>R${idx}</span><strong>${val}</strong>
          </div>`;
        })
        .join('');
      return `<div class="core-card">
        <div class="core-head">
          <span class="core-name">Çırak ${core.tid}</span>
          <span class="tid-badge mono">TID=${core.tid}</span>
        </div>
        <div class="reg-grid">${regsHtml}</div>
      </div>`;
    })
    .join('');

  const profile = engine.getLatencyProfile();
  globalLatBadge.textContent = `${profile.global} cycle`;
  sharedLatBadge.textContent = `${profile.shared} cycle`;

  const gSet = new Set(snap.lastMemAccess?.space === 'global' ? snap.lastMemAccess.addresses : []);
  const gMode = snap.lastMemAccess?.space === 'global' ? snap.lastMemAccess.mode : null;
  renderRegions(globalRegionsEl, snap.globalMem, currentExample.globalRegions, gSet, gMode, 'Boş.');

  const sSet = new Set(snap.lastMemAccess?.space === 'shared' ? snap.lastMemAccess.addresses : []);
  const sMode = snap.lastMemAccess?.space === 'shared' ? snap.lastMemAccess.mode : null;
  renderRegions(sharedRegionsEl, snap.sharedMem, currentExample.sharedRegions, sSet, sMode, 'Ortak Masa bu örnekte kullanılmıyor.');

  perfCpuLine.textContent = `Tek Çekirdek CPU Tahmini: ~${snap.stats.estimatedCpuCycles} cycle | ScratchGPU: ${snap.cycle} cycle`;
  perfOpsLine.textContent = `ALU: ${snap.stats.aluOpsTotal} · VRAM: ${snap.stats.globalReads + snap.stats.globalWrites} · Shared: ${snap.stats.sharedReads + snap.stats.sharedWrites}`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

for (const ex of GPU_EXAMPLES) {
  const opt = document.createElement('option');
  opt.value = ex.id;
  opt.textContent = ex.name;
  presetSelect.appendChild(opt);
}

tabSteps.addEventListener('click', () => {
  tabSteps.classList.add('active');
  tabEdit.classList.remove('active');
  viewSteps.classList.remove('hidden');
  viewEdit.classList.add('hidden');
});
tabEdit.addEventListener('click', () => {
  tabEdit.classList.add('active');
  tabSteps.classList.remove('active');
  viewEdit.classList.remove('hidden');
  viewSteps.classList.add('hidden');
});
presetSelect.addEventListener('change', () => selectPreset(presetSelect.value));
latencySelect.addEventListener('change', () => {
  engine.setLatencyProfile(latencySelect.value as 'edu' | 'real');
  compileAndLoad();
});
btnAssemble.addEventListener('click', () => {
  compileAndLoad();
  tabSteps.click();
});
btnStepInst.addEventListener('click', () => {
  stopAutoRun();
  renderExpert(engine.stepInstruction());
});
btnStepCycle.addEventListener('click', () => {
  stopAutoRun();
  renderExpert(engine.stepCycle());
});
btnRun.addEventListener('click', () => {
  if (runTimer !== null) {
    stopAutoRun();
    return;
  }
  btnRun.textContent = '⏸ Durdur';
  runTimer = window.setInterval(() => {
    const snap = engine.stepInstruction();
    renderExpert(snap);
    if (snap.status === 'HALTED' || snap.status === 'ERROR') stopAutoRun();
  }, 550);
});
btnReset.addEventListener('click', () => {
  stopAutoRun();
  engine.reset();
  renderExpert(engine.getSnapshot());
});

selectPreset(GPU_EXAMPLES[0].id);
