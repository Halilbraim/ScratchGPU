/**
 * ScratchGPU v0.1 Hazır Örnek Programlar (Presets)
 * Her örnek, bellek bölgelerinin renkli/isimli haritasını içerir.
 */

export interface MemRegion {
  label: string;
  start: number;
  end: number; // dahil
  tone: 'cyan' | 'indigo' | 'amber' | 'emerald';
}

export interface GpuExample {
  id: string;
  name: string;
  subtitle: string;
  goalText: string;
  globalMemInit: Record<number, number>;
  globalRegions: MemRegion[];
  sharedRegions: MemRegion[];
  code: string;
}

export const GPU_EXAMPLES: GpuExample[] = [
  {
    id: 'vector-add',
    name: '1. Paralel Vektör Toplama (C = A + B)',
    subtitle: '8 çırak aynı anda A ve B sayılarını toplayıp C kutusuna yazar',
    goalText:
      'Amaç: A kutularındaki [10, 20, ..., 80] ile B kutularındaki [5, 4, ..., 7] sayılarını tek tek döngü kurmadan 8 çekirdekle AYNI ANDA toplayıp Sonuç C kutularına yazmak.',
    globalRegions: [
      { label: 'A Listesi [0..7]', start: 0, end: 7, tone: 'cyan' },
      { label: 'B Listesi [8..15]', start: 8, end: 15, tone: 'indigo' },
      { label: 'Sonuç C = A + B [16..23]', start: 16, end: 23, tone: 'emerald' }
    ],
    sharedRegions: [],
    globalMemInit: {
      0: 10, 1: 20, 2: 30, 3: 40, 4: 50, 5: 60, 6: 70, 7: 80,
      8: 5,  9: 4,  10: 3, 11: 2, 12: 1, 13: 9, 14: 8, 15: 7
    },
    code: `; ScratchGPU İlk Program: C[i] = A[i] + B[i]
; A = [0..7], B = [8..15], Sonuç C = [16..23]

MOVI    R0, 0           ; R0 = A'nın başlangıç adresi (0)
ADD     R0, R0, TID     ; Her çırak kendi adresini bulur (0..7)
LOAD_G  R1, [R0]        ; A[TID] sayısını Ana Depo'dan R1 cebine al

MOVI    R2, 8           ; R2 = B'nin başlangıç adresi (8)
ADD     R2, R2, TID     ; Her çırak B'deki adresini bulur (8..15)
LOAD_G  R3, [R2]        ; B[TID] sayısını Ana Depo'dan R3 cebine al

ADD     R4, R1, R3      ; 8 ÇIRAK AYNI ANDA TOPLAR: R4 = R1 + R3

MOVI    R5, 16          ; R5 = Sonuç C'nin başlangıç adresi (16)
ADD     R5, R5, TID     ; Her çırak C'deki adresini bulur (16..23)
STORE_G [R5], R4        ; Toplamı Ana Depo'daki C[TID] kutusuna yaz
HALT`
  },
  {
    id: 'ai-fma-layer',
    name: '2. Yapay Zeka Nöron Katmanı (y = w*x + b)',
    subtitle: 'Yapay zekanın kalbi FMA komutuyla 8 nöron aynı anda hesaplanır',
    goalText:
      'Amaç: 8 farklı yapay sinir ağı nöronunun y = (ağırlık × giriş) + bias hesabını tek FMA komutuyla 1 saat vuruşunda paralel hesaplamak.',
    globalRegions: [
      { label: 'Giriş x [0..7]', start: 0, end: 7, tone: 'cyan' },
      { label: 'Ağırlık w [8..15]', start: 8, end: 15, tone: 'indigo' },
      { label: 'Bias b [16..23]', start: 16, end: 23, tone: 'amber' },
      { label: 'Nöron Çıktısı y [24..31]', start: 24, end: 31, tone: 'emerald' }
    ],
    sharedRegions: [],
    globalMemInit: {
      0: 2,  1: 3,  2: 4,  3: 5,  4: 1,  5: 6,  6: 7,  7: 8,
      8: 10, 9: 5,  10: 2, 11: 3, 12: 9, 13: 4, 14: 2, 15: 5,
      16: 1, 17: 1, 18: 2, 19: 0, 20: 3, 21: 1, 22: 2, 23: 4
    },
    code: `; Yapay Zeka Katmanı: y[i] = w[i] * x[i] + b[i]
; x=[0..7], w=[8..15], b=[16..23], çıktı y=[24..31]

MOVI    R0, 0
ADD     R0, R0, TID
LOAD_G  R1, [R0]        ; R1 = giriş x[TID]

MOVI    R0, 8
ADD     R0, R0, TID
LOAD_G  R2, [R0]        ; R2 = ağırlık w[TID]

MOVI    R0, 16
ADD     R0, R0, TID
LOAD_G  R3, [R0]        ; R3 = bias b[TID]

FMA     R3, R1, R2      ; 8 NÖRON AYNI ANDA: R3 = (x * w) + b

MOVI    R0, 24
ADD     R0, R0, TID
STORE_G [R0], R3        ; Sonucu Çıktı y[TID] kutusuna yaz
HALT`
  },
  {
    id: 'shared-sync',
    name: '3. Shared Memory + SYNC (Ortak Masa)',
    subtitle: 'Yavaş Ana Depo yerine hızlı Ortak Masaya 1 kez indirip tekrar kullan',
    goalText:
      'Amaç: 8 çırak Ana Depo’dan [0..7] sayılarını TEK SEFERDE hızlı Ortak Masaya (Shared Memory) indirir, SYNC ile herkesi bekler, sonra Ortak Masadan (2 cycle!) defalarca hızlıca okuyup hesaplar.',
    globalRegions: [
      { label: 'Giriş Verisi [0..7]', start: 0, end: 7, tone: 'cyan' },
      { label: 'Hesaplanan Sonuç [16..23]', start: 16, end: 23, tone: 'emerald' }
    ],
    sharedRegions: [
      { label: 'Ortak Masa Verisi [0..7]', start: 0, end: 7, tone: 'emerald' }
    ],
    globalMemInit: {
      0: 4, 1: 8, 2: 12, 3: 16, 4: 20, 5: 24, 6: 28, 7: 32
    },
    code: `; Shared Memory + SYNC (Ortak Masa) Örneği
MOVI    R0, 0
ADD     R0, R0, TID     ; R0 = kendi numaran (0..7)
LOAD_G  R1, [R0]        ; Yavaş Ana Depo'dan (10 cycle) 1 kez al
STORE_S [R0], R1        ; Hızlı Ortak Masaya (2 cycle) koy
SYNC                    ; DUR! Herkes masaya koymadan devam etme!

LOAD_S  R2, [R0]        ; Kendi sayını Ortak Masadan hızla al (2 cycle)
MOVI    R3, 0
LOAD_S  R4, [R3]        ; Ortak katsayı Shared[0] = 4 (2 cycle)

MUL     R5, R2, R4      ; R5 = sayı * 4
FMA     R5, R2, R4      ; R5 = R5 + (sayı * 4)

MOVI    R6, 16
ADD     R6, R6, TID
STORE_G [R6], R5        ; Sonucu Ana Depo [16..23]'e yaz
HALT`
  }
];
