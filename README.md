# ⚡ ScratchGPU (`v0.1`)

**An open-source, from-scratch 8-Core SIMT Mini-GPU Architecture, 16-Bit RISC ISA, Assembler & Cycle-Accurate Visual Simulator.**

> 🌐 **Live Interactive Demo:** https://halilbraim.github.io/ScratchGPU/

---

## 🎯 Why ScratchGPU?
Modern AI runs on massive parallel compute (GPUs), yet GPU internals remain a black box for most students and engineers. **ScratchGPU** is an open, modular, from-scratch GPU architecture project designed to make SIMT execution, warp divergence, and GPU memory hierarchy (*Register → Shared Memory → Global VRAM*) transparent, interactive, and hackable — starting as a **Golden Reference Simulator (`v0.1`)** and evolving toward **Verilog / FPGA hardware (`Phase 2`)**.

---

## ✨ Features (`v0.1`)
- **👁️ Simple Mode (CPU vs GPU Live Race):**
  - Side-by-side race comparing **1 CPU core (serial)** vs **8 ScratchGPU cores (parallel SIMT)**
  - Interactive **Vector Addition (`A + B`)**, **AI Neuron Layer (`w × x + b` FMA)**, and **`if-else` Warp Divergence** visualizer
- **🔧 Expert Cockpit (16-Bit RISC ISA & Cycle-Accurate Engine):**
  - **8 SIMT Cores (`Core 0..7`)** with `3-bit` Thread IDs (`TID = 0..7`)
  - **8 Registers per Core (`R0..R7`)** — SRAM (`1 cycle`)
  - **3-Tier Memory Hierarchy:** Register (`1 cyc`) · Shared Memory (`2 / 10 cyc`) · Global VRAM (`10 / 400 cyc`)
  - **11-Instruction 16-Bit RISC ISA:** `MOVI`, `LOAD_G`, `STORE_G`, `LOAD_S`, `STORE_S`, `ADD`, `SUB`, `MUL`, `FMA`, `SYNC`, `HALT`
  - Live **16-bit binary encoding**, cycle counter, memory stall indicator, and CPU vs GPU speedup telemetry

---

## 🧱 Architecture Overview

```text
  [ 1 Control Unit (CU) — Single Instruction Broadcast (SIMT) ]
        |      |      |      |      |      |      |      |
     [C0]   [C1]   [C2]   [C3]   [C4]   [C5]   [C6]   [C7]    (8 ALUs + R0..R7 SRAM)
                                |
                   [ Shared Memory — 64 cells (SRAM) ]
                                |
                   [ Global Memory / VRAM — 256 cells (DRAM) ]
```

---

## 🚀 Run Locally

```bash
git clone https://github.com/Halilbraim/ScratchGPU.git
cd ScratchGPU
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser.

---

## 🗺️ Roadmap
- [x] **v0.1:** 8-Core SIMT Engine, 16-Bit RISC ISA, Assembler, Simple CPU vs GPU Race & Expert Cockpit
- [ ] **v0.2:** `4×4` Matrix Multiplication kernel, `CMP`/`BRANCH` active-mask Warp Divergence in the ISA, and Shared vs Global Memory benchmark
- [ ] **v0.3:** Multi-Warp Latency Hiding (Occupancy) simulator
- [ ] **Phase 2:** Verilog / SystemVerilog RTL implementation & waveform simulation (FPGA target)

---

## 🇹🇷 Türkçe Özet
**ScratchGPU**, yapay zekanın arkasındaki paralel işlemci (GPU) mimarisini sıfırdan anlamak ve açık kaynak olarak geliştirmek için başlatılmış bir **8 çekirdekli SIMT Mini-GPU mimarisi ve döngü-bazlı simülatör** projesidir. Hem **Sade Görünüm** (CPU vs GPU canlı yarışı ve `if-else` Warp Divergence) hem de **Uzman Kokpiti** (16-bit makine kodu, 8 çekirdek yazmaçları ve 3 katmanlı bellek hiyerarşisi) içerir.

Katkıda bulunmak isteyen herkes Issue / Pull Request açabilir!

## 📄 License
MIT © 2026 Halil İbrahim Güven
