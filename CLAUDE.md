# ScratchGPU

Vite + TypeScript ile 8 çekirdekli SIMT mini-GPU simülatörü. Kullanıcıyla Türkçe konuş; README İngilizcedir.

- `src/isa.ts`: 16 bit komut seti · `src/assembler.ts`: çevirici · `src/gpuEngine.ts`: motor
- `src/examples.ts`: örnek programlar · `src/main.ts`: arayüz
- Geliştirme: `npm run dev` · Derleme ve tip denetimi: `npm run build`
- Komut seti değişirse `isa.ts`, `assembler.ts`, `gpuEngine.ts` ve README birlikte güncellenir.
- Otomatik test yok: değişiklikten sonra derle ve örnekleri tarayıcıda çalıştır.
- GitHub'a push canlı siteyi günceller (`.github/workflows/deploy.yml`): push'tan önce kullanıcıya sor.
