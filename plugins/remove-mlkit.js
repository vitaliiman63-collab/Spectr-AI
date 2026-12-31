// SpectrAI: убираем Google ML Kit barcode-scanning из сборки.
// QR-обмен переходит на свой файловый формат (см. roadmap-features.md, раздел 2.1),
// сканер штрихкодов не используется — камера для съёмки фото работает без ML Kit.
// Экономия: libbarhopper_v3.so (~4.9 МБ) + mlkit_barcode_models (~0.9 МБ).
// Если QR-сканирование понадобится позже — берём лёгкий декодер (~50 КБ), не ML Kit.
function withNoMlKitBarcode(config) {
  const mods = config.mods || (config.mods = {});
  const android = mods.android || (mods.android = {});
  const appBuildGradle = android.appBuildGradle || (android.appBuildGradle = []);
  appBuildGradle.push((cfg) => {
    const marker = 'spectrai-no-mlkit';
    const block = [
      '// spectrai-no-mlkit: exclude Google ML Kit barcode (QR-обмен файловый, roadmap 2.1)',
      "configurations.all {",
      "    exclude group: 'com.google.mlkit', module: 'barcode-scanning'",
      '}',
      '',
      '',
    ].join('\n');
    if (!cfg.modResults.contents.includes(marker)) {
      // ВСТАВКА В НАЧАЛО ФАЙЛА: configurations.all — верхний уровень Gradle, не внутри android {}
      cfg.modResults.contents = block + cfg.modResults.contents;
    }
    return cfg;
  });
  return config;
}

module.exports = withNoMlKitBarcode;
