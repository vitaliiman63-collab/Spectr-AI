# SpectrAI — Инструкция по применению (научная справка)

Назначение: единый источник текстов «Инструкция по применению» для каждой настройки. Каждая запись — готовый текст для UI (впоследствии переносится в i18n, ru+en). Стиль: наука без жаргона, простые числа, ограничения называем честно. Правила языка: термины дублируются ru/en; никаких названий чужих приложений.

Правила экрана инструкции (v12):
- Если пункт описывает РЕАЛЬНУЮ кнопку/элемент приложения — перед ним рисуется чип: мини-иконка этой кнопки (те же иконки, что в приложении) в её настоящем цвете (play — синий, запись/стоп — красный, «Классика» — зелёный, нейро — серый, фото — жёлтый).
- Если кнопки нет — остаётся обычная точка-буллет.
- Цвета разделов согласованы с языком приложения: библиотека — синяя #58A6FF, редактор звука — оранжевый #D29922, частотный анализ — зелёный #3FB950, запись — красная #F85149, настройки — серые #8B949E.
- Реализация: массив GUIDE_CHIPS (фраза → иконка + цвет) в app/user-guide.tsx; порядок фраз важен (конкретные раньше общих).
- Язык пунктов (правило v13, 31.12.2026): пункт отвечает на вопрос «что Я ДЕЛАЮ», а не «как устроено внутри». Внутренние факты (демо/не демо, пути кода, /health /generate) в тексты не попадают; вместо «реально включает» — просто «включает».
- Актуальное состояние: v29 — защита запуска сессии: одновременная запись WAV в один файл заменена одной (повторные запуски ждут первую), параллельные запуски движка дедуплицированы, у зависшей записи таймаут 8 с (честный отказ вместо зависания); кнопка «Запустить сессию» на время старта показывает «Запускаем…» и блокируется — одно нажатие достаточно. Журнал дополнен записями движка и генератора (engine:start/ok/fail, gen:write/ok/fail) — точная диагностика почему сигнал или запись не стартовали. v28 — радиосканер по образцу ИТК-сканера: интернет-микс из 1–3 живых станций одновременно (список расширен до 14 каналов, 8 речевых: DE/EN/NL/ES/CN/HK), перед включением канала — проверка доступности (fetch GET Range 2,5 с), мёртвый канал сменяется соседним, перескок по шагу; «Банка (офлайн)» — 5 синтетических станций-псевдоголосов, куски в случайном порядке. Шаг — ползунок 100–500 мс, меняется на ходу; «Запустить сессию» сразу открывает Студию с идущей записью. v27 — радиосканер: два источника — «Банка (офлайн)» (5 синтетических станций-псевдоголосов, куски в случайном порядке) и «Интернет-радио» (вшитый список живых потоков: DE/EN/NL/FR/PL/CN, HLS + mp3); шаг — ползунок 100–500 мс, меняется на ходу; «Запустить сессию» сразу открывает Студию с идущей записью. v26 — пресеты Быстрого старта запускают настоящий звук: «Охота за призраками» — белый шум из динамика + запись микрофона, «Радио-сканер» — синтез переключения каналов с шагом 100–500 мс (меняется и до, и во время записи), «Научный контроль» — розовый шум, «Очистка голоса» — только микрофон. Описания пресетов теперь честные и переведённые (RU/EN). Сессия пишет 30 секунд, остановка записи на любом экране гасит генератор. v25 — названия записей в Библиотеке теперь следуют языку: в сессии хранится ключ пресета (монитор, пресеты Быстрого старта, «микрофон»/«AUX-вход»), а заголовок и бейдж карточки рисуются переводом в реальном времени; старые записи, у которых название сохранено строкой, распознаются автоматически (проверка на известные названия и на англ., и на рус.). Записи до этой сборки с неизвестным названием показываются как есть. v24 — жёсткие русские подписи Настроек переведены в словарь: лейблы «Модель/Арх/Вход/Классы/Задержка/Размер» (блоки AI-аудио и AI-фото), значения аудио-блока («GTCRN (нейро-очистка)», «локально, в реальном времени»), «Настройки сервера», заголовок «ОБУЧЕНИЕ AI» — теперь весь экран следует выбранному языку. v23 — в Настройках появился блок «План проекта»: список шагов (что готово, что делается, что ждёт) с прогрессом и кнопкой «Обновить»; данные подтягиваются из plan.json в репо (источник — один и тот же для Алисы и приложения); свежая версия — при открытии Настроек и по кнопке, при отсутствии сети — сохранённая или вшитая копия. План обновляется при КАЖДОМ шаге вместе с коммитом. v22 — блок «AI движок фото» в Настройках показывает настоящую модель UltraFace RFB-320 (было «Демо-детекция (заглушка)»); пункт про неудавшуюся запись переписан понятным языком: «если запись не удалась и кадры не сохранились, приложение честно скажет об этом и предложит попробовать снова». v21 — настоящая детекция лиц UltraFace RFB-320 (1,2 МБ, MIT, Linzaer): кадры с камеры проходят через нейросеть прямо на телефоне; у каждой находки — настоящий процент уверенности; демо-заглушки убраны, если кадры не сохранились — приложение говорит об этом честно. Экспорт JSON отражает настоящую архитектуру. v20 — честная волна таймлайна: рисуется из PCM по пикселям (пик на колонку), непрерывная огибающая без «шляпок», тишина — тонкая линия; при зуме виден настоящий срез звука. Коммит c36c66b (переделка низа: шторка-кнопка, транспорт вниз, панель «Частота» вырезана) ОТМЕНЕН владельцем — откат 3371951, всё как было на e90cab0; переделку делаем пошагово. v18 — шторка эффектов сгруппирована в «Правка/Звук/Ещё» (коммит 105d3dd). v17 — нормализация после нейро-очистки ВСЕГДА автоматом, кнопка «Нормализация громкости» убрана (решение владельца: никаких лишних кнопок); «Классика» громкость не меняет. Честные карточки моделей (ddd1010): GTCRN 523 КБ вместо «12.4 МБ», фото-детекция помечена как демо-заглушка. v13 — убраны пункты «реальную волну, а не демо» и «свежая инструкция всегда в последней версии»; переписаны «Запустить сессию», «Полный тест» (без /health /generate), «Анализ сохраняется вместе с записью».

Принципы (для всех текстов):
- Ползунок: нейтраль в центре тракта, края — физический упор (максимальная возможность).
- Эффекты накапливаются — каждая обработка пишет поверх предыдущей.
- Настройка всегда говорит, что она НЕ передаёт.

---

## 1. Уровень и громкость

### Группировка шторки эффектов — Правка / Звук / Ещё (v18, 105d3dd)
RU: Вкладка «Эффекты» сгруппирована в три сворачиваемые карточки. «Правка» — вырезка, обрезка тишины, реверс, скорость, затухание. «Звук» — усиление, нормализация. «Ещё» — питч, эквалайзер, компрессор, гейт, реверб. Тап по карточке раскрывает её эффекты; открыта одна группа за раз, при старте открыта «Правка». Выбор группы запоминается до конца сессии.
EN: The Effects tab is grouped into three collapsible cards. «Editing» — cut, trim silence, reverse, speed, fade. «Sound» — amplify, normalize. «More» — pitch, equalizer, compressor, gate, reverb. Tap a card to expand its effects; one group is open at a time, «Editing» starts open. The choice is remembered for the session.

### Автонормализация после нейро-очистки — ВСЕГДА, без кнопок и настроек (v17, 31.12.2026)
RU: В режиме «Нейро-модель» после очистки звука громкость выравнивается автоматически: самый громкий пик результата поднимается до −1 дБ — тихая запись звучит громче и ровнее, ничего нажимать не нужно. Никаких кнопок: это часть нейро-очистки, а не отдельный эффект. Усиление ограничено ±24 дБ: полностью тишина так не выправляется — это физика, а не «умная громкость». Режим «Классика» громкость не меняет: он остаётся честным шумодавом с двумя ползунками («Сила шумоподавления» и «Сохранение голоса»).
EN: In «Neural» mode, cleanup automatically ends with volume leveling: the loudest peak of the result is raised to −1 dB — quiet recordings sound louder and steadier, nothing to press. No buttons: it is part of the neural cleanup, not a separate effect. Gain is limited to ±24 dB: pure silence cannot be fixed this way — that is physics, not «smart loudness». «Classic» mode leaves volume untouched: it stays an honest denoiser with two sliders (Strength and Voice Preserve).

### Усиление (Gain) / Amplify — −24…+24 дБ, шаг 0.5
RU: Усиление измеряется в децибелах (дБ). Децибел — логарифмическая шкала: каждые +6 дБ удваивают громкость сигнала, каждые −6 дБ уменьшают вдвое. +12 дБ — громче в 4 раза, +24 дБ — в 16 раз. Ошибка честности: усиление не «вытягивает» детали из тишины — оно поднимает звук и его шум одинаково. Если после усиления волна на экране не выросла до упора — сигнал ограничен запасом записи. При слишком сильном усилении peaks упираются в максимум (клиппинг) — появляются искажения.
EN: Gain is measured in decibels (dB), a logarithmic scale: +6 dB doubles loudness, −6 dB halves it. +12 dB = ×4, +24 dB = ×16. Gain does not recover hidden detail — it raises signal and its noise together. Too much gain pushes peaks into the ceiling (clipping) and adds distortion.

### Нормализация (Normalize) — цель −12…0 дБFS, по умолчанию −1.0 дБ
RU: Нормализация поднимает запись ровно до заданного пика. Самый громкий пик становится равен выбранному уровню, всё остальное пропорционально вырастает. По умолчанию цель −1.0 дБ, а не 0: запас 1 дБ защищает от клиппинга при любом последующем эффекте и от переполнения в плеерах. Нормализация не меняет соотношение громких и тихих частей — меняется только общий масштаб. Это не «громче всегда»: если запись уже громкая, нормализация может её снизить.
EN: Normalization scales the recording so its loudest peak reaches the chosen target. Default target is −1.0 dBFS, not 0: the 1 dB headroom protects against clipping in later steps and in playback. It changes overall scale only — it does not rebalance loud vs. quiet parts.

### Фейд (Fade) — длительность 0…5000 мс, тип: нарастание / затухание / оба
RU: Плавное появление или затухание управляет огибающей громкости: с начала отрезка громкость растёт от нуля (или с конца падает в ноль) по линейному закону. Полная тишина на границах убирает щелчки при склейке и резкие обрывы. Ограничение: фейд меняет только громкость, тембр остаётся прежним.
EN: Fade shapes the volume envelope: from zero at the start (or down to zero at the end) along a linear ramp. Full silence at the edges removes clicks and hard cuts. It changes loudness only — timbre stays the same.

## 2. Время

### Скорость (Speed) — 0.25×…4.00×, логарифмическая шкала, шаг 0.05
RU: Скорость меняет длительность записи: 2× — вдвое быстрее, 0.5× — вдвое медленнее и длиннее. Изменение честное: образцы пересчитываются с интерполяцией, поэтому при замедлении звук остаётся ровным. Важно: высота тона сдвигается вместе со скоростью — при 2× голос звучит выше, при 0.5× ниже. Так работает любая запись на плёнке: длительность и высота тона связаны. Отдельного «замедления без изменения голоса» здесь нет. Шкала ползунка логарифмическая: 1.00× в центре, одинаковое расстояние слева и справа даёт одинаковые «кратности» (0.5× и 2× — на равном расстоянии от центра).
EN: Speed resamples the audio: 2× plays twice as fast, 0.5× twice as slow and longer. Samples are interpolated, so slowed audio stays smooth. Pitch shifts together with speed — at 2× the voice sounds higher, at 0.5× lower; duration and pitch are physically linked (as on tape). The slider scale is logarithmic: 1.00× at center, 0.5× and 2× equidistant from it.

### Выделение и отрезки (Selection / Cut)
RU: Таймлайн позволяет выделить любую часть записи. «Разделить» режет отрезок на границах выделения, «Изолировать» оставляет только выбранное внутри контекста, «Дубль» копирует отрезок, «Зациклить» повторяет его при прослушивании. Стыки склеиваются с кроссфейдом (0…100 мс): короткое перекрытие соседних кусков убирает щелчок на границе, потому что волна плавно переходит вместо скачка.
EN: The timeline lets you select any region. «Split» cuts at selection bounds, «Isolate» keeps only the selection in context, «Duplicate» copies it, «Loop» repeats it during playback. Cuts are joined with a crossfade (0–100 ms): a short overlap smooths the transition and removes the click at the seam.

## 3. Тембр и динамика (реализация по очереди — научная база)

### Эквалайзер (EQ) — полосы ±12 дБ, шаг 0.5
RU: Эквалайзер усиливает или ослабляет отдельные частотные области: низ (тело, гул), середину (разборчивость голоса), верх (воздух, шипение) и «присутствие» (2–4 кГц — зона разборчивости речи). Подъём на +6 дБ в полосе удваивает энергию этих частот. Ограничение: EQ не удаляет шум целиком — он перераспределяет энергию по спектру; узкие помехи точнее убираются в модуле частот.
EN: EQ boosts or cuts frequency regions: low (body, rumble), mid (speech clarity), high (air, hiss) and «presence» (2–4 kHz, the intelligibility band). A +6 dB boost doubles the energy in that band. EQ redistributes spectral energy — it does not remove a noise completely; narrow interferences are better handled in the frequency module.

### Компрессор (Compressor) — порог −60…0 дБ, отношение 1:1…20:1, атака 0.1–100 мс, восстановление 10–1000 мс
RU: Компрессор сжимает динамический диапазон: когда сигнал громче порога, его подъём ослабляется в «отношение» раз (4:1 — превышение на 8 дБ на выходе даёт 2 дБ). Атака (мс) — как быстро срабатывает сжатие; слишком быстрая атака «съедает» резкие атаки звука, слишком медленная пропускает выбросы. Восстановление (мс) — как быстро компрессор отпускает; слишком быстрое даёт «качание» громкости, слишком медленное глушит тихие фразы после громких. Итог: тихое слышно, громкое не вылетает.
EN: The compressor reduces dynamic range: above the threshold, the signal is attenuated by the ratio (4:1 turns +8 dB of overshoot into +2 dB). Attack sets how fast the gain reduction engages; too fast smears transients, too slow lets peaks through. Release sets how fast it lets go; too fast «pumps», too slow ducks quiet phrases after loud ones. Net effect: quiet becomes audible, loud stays controlled.

### Гейт (Gate) — порог −80…0 дБ, атака 0.1–50 мс, удержание 1–500 мс, восстановление 5–1000 мс
RU: Гейт приглушает всё тише порога — например, паузы и фоновый шум между фразами. Атака — как быстро гейт открывается (чтобы не «съесть» начало слова), удержание — сколько после падения сигнала он ещё открыт, восстановление — как плавно закрывается. Ограничение: гейт не отличает шум от нужного звука — только громкость. Если фон громче порога, он пройдёт.
EN: The gate mutes everything below the threshold — pauses and background noise between phrases. Attack sets how fast it opens (so word onsets survive), hold keeps it open after the signal drops, release smooths the close. It judges loudness only, not content: noise above the threshold passes through.

### Реверберация (Reverb) — комната 0–1, затухание 0.1–10 с, «влажность» 0–1, демпфирование 0–1
RU: Реверберация добавляет «хвост» помещения: звук отражается от стен и затухает. Затухание (сек) — время спада отражений: маленькая комната ~0.5 с, зал ~3–6 с. Влажность — доля отражённого звука в миксе. Демпфирование гасит высокие частоты в хвосте — оно отличает «деревянную комнату» от «бетонной». Ограничение: реверберация добавляет энергию после звука и не убирает существующую гулкость записи.
EN: Reverb adds the room's tail: reflections decay over time. Decay (seconds) is the reverb time — a small room ~0.5 s, a hall ~3–6 s. Wet mix sets the share of reflected sound. Damping absorbs highs in the tail — that is what separates a «wooden» room from a «concrete» one. Reverb adds energy after the sound; it cannot remove a dull room tone already baked into the recording.

### Питч (Pitch) — ±12 полутонов, ±100 центов
RU: Питч сдвигает высоту тона. Полутон — минимальный музыкальный шаг; октава = 12 полутонов = двойная частота. Точная подстройка — в центах: 100 центов = 1 полутон, 1 цент = 0.06%. Сдвиг частоты считается по формуле f×2^(n/12), где n — полутона. Ограничение: сдвиг тона меняет и длительность, если не делать сложную коррекцию — поэтому мелкие сдвиги звучат чисто, большие добавляют характер.
EN: Pitch shifts the tonal height. A semitone is the smallest musical step; an octave = 12 semitones = doubled frequency. Fine tuning is in cents: 100 cents = 1 semitone, 1 cent = 0.06%. Frequency scales as f×2^(n/12). Small shifts sound clean; large shifts change character (and duration, unless heavy correction is applied).

### Обрезка тишины (Trim) — порог −60…−10 дБ
RU: Обрезка находит отрезки тише порога и убирает их с краёв и между фразами. Порог измеряется в дБ ниже пика записи: −40 дБ — стандартная чувствительность. Слишком низкий порог (−60) оставляет шум, слишком высокий (−10) может срезать тихие начала фраз. Перед применением слушай границы.
EN: Trim finds runs quieter than the threshold and removes them at the edges and between phrases. Threshold is measured relative to the recording's peak: −40 dB is a standard sensitivity. Too low (−60 dB) keeps noise; too high (−10 dB) may cut quiet word onsets. Audition the boundaries before applying.

## 4. AI-очистка

### Как работает AI-очистка (честная механика) / How AI Clean actually works
RU: Внутри — не нейросеть, а честный автомат: спектральное вычитание шума. Звук делится на кадры по 4096 отсчётов, для каждого считается спектр; по «тихим» кадрам строится модель шума, и он вычитается из спектра кадра. Всё считается на устройстве, без интернета.
Выбранный профиль реально управляет обработкой: «Сила» задаёт глубину вычитания (в профиле 70% / 90% / 35%), «Сохранение голоса» ослабляет вычитание в голосовой полосе 300–3400 Гц (в профиле 85% / 60% / 95%), срезы частот профиля (НЧ-80/120/40 Гц, ВЧ-8000/6000/16000 Гц) усиливают вычитание за пределами этой полосы.
Ползунки «Сила шумоподавления» и «Сохранение голоса» в панели перекрывают значения профиля. Счётчики использования профилей считаются по-настоящему: каждая обработка с выбранным профилем +1. Прогресс «Обучение AI» — реальный счётчик обработок, оценок и профилей; он показывает накопленный опыт, а не нейросеть.
EN: Inside is not a neural network but an honest automatic process: spectral noise subtraction. Audio is split into 4096-sample frames, a spectrum is computed for each; the noise model is built from "quiet" frames and subtracted. Everything runs on-device, offline.
The selected profile genuinely drives processing: Strength sets subtraction depth (70% / 90% / 35% per profile), Voice Preserve reduces subtraction in the 300–3400 Hz speech band (85% / 60% / 95%), profile frequency cuts (low 80/120/40 Hz, high 8000/6000/16000 Hz) intensify subtraction outside that band.
The panel sliders (Noise strength / Voice preserve) override profile values. Profile usage counters are real: each processing with a selected profile adds +1. The "AI learning" progress is an actual counter of processing events, ratings and profiles — accumulated experience, not a neural network.

### Движок очистки: Классика / Нейро (Clean engine: Classic / Neural)
RU: Переключатель выбирает, какой обработчик выполняет очистку. «Классика» — спектральное вычитание шума: полная частотная полоса записи, параметры «Сохранение голоса» и срезы частот профиля активно управляют обработкой. «Нейро» — настоящая нейросетевая модель GTCRN: 48 тысяч обученных параметров в файле весов 523 КБ; модель обучена отличать речь от шума на тысячах записей и восстанавливает чистый спектр кадра за один проход. Модель работает на частоте 16 кГц — полоса до 8 кГц: частоты выше 8 кГц в нейро-режиме не сохраняются, голос звучит естественно, но «воздух» записи (высокие шипящие, блеск) сужается. «Сила шумоподавления» в нейро-режиме честно управляет смешиванием: 100% — чистый выход модели, ниже — смесь с исходным звуком. Всё считается на устройстве, без интернета.
EN: The switch chooses which processor performs the cleanup. «Classic» — spectral noise subtraction: the full frequency band of the recording, with «Voice Preserve» and profile cuts actively shaping the process. «Neural» — a real neural network, the GTCRN model: 48 thousand trained parameters in a 523 KB weights file; it was trained to separate speech from noise on thousands of recordings and restores a clean frame spectrum in one pass. The model runs at 16 kHz — band up to 8 kHz: frequencies above 8 kHz are not preserved in the neural mode, so the voice stays natural while the «air» of the recording narrows. «Denoise Strength» in the neural mode honestly controls blending: 100% — the pure model output, lower — a mix with the original sound. Everything runs on-device, offline.
Как пользоваться (шаги): открой запись в редакторе → вкладка «AI Очистка» → выбери движок: «Классика» — управляемая очистка по ползункам и профилю, «Нейро-модель» — нейросетевая очистка одним проходом; задай «Силу шумоподавления» → нажми «Очистить звук». Обработка идёт с индикатором прогресса; по завершении результат открывается в редакторе — сравни на слух. Если нейро-модель не смогла инициализироваться, приложение покажет алерт неуспеха и запись останется без изменений.
EN (how to use): Open a recording in the editor → the «AI Clean» tab → pick the engine: «Classic» — slider-driven cleanup, «Neural» — one-pass neural cleanup; set «Denoise Strength» → tap «Clean sound». Processing shows a progress bar; when done, the result opens in the editor — compare by ear. If the neural model fails to initialize, the app shows a failure alert and the recording stays unchanged.

### Очистка голоса (Voice Clean)
RU: Профиль мягкой очистки: убирает ровный фоновый шум (шипение, гул), сохраняя голос. Работает по спектру: звук раскладывается на частоты, ровный шум вычитается, голосовые частоты сохраняются. Честное ограничение: очистка не восстанавливает то, что перекрыто шумом целиком — она убирает фон вокруг.
EN: Gentle profile: removes steady background noise (hiss, hum) while keeping the voice. Spectral approach: audio is decomposed into frequencies, steady noise is subtracted, speech bands are preserved. Honest limit: it removes noise around a sound, it does not restore what noise fully masked.

### Сильное шумоподавление (Heavy Denoise)
RU: Агрессивный профиль: убирает шум глубже, но с большей вероятностью затрагивает и полезный звук — голос может звучать чуть «жидко». Рекомендация: для тихих записей с сильным фоном, когда важна разборчивость.
EN: Aggressive profile: removes more noise but is more likely to touch the useful signal — the voice may sound slightly thin. Recommended for quiet recordings with strong background, when intelligibility matters.

### Деликатная очистка (Gentle Touch)
RU: Самый бережный профиль: убирает только ровный, постоянный фон. Пульсирующие и переменные звуки (дыхание, шаги) остаются — они могут быть нужным содержанием записи.
EN: The most careful profile: removes only steady, constant background. Pulsing and changing sounds (breath, steps) remain — they may be content, not noise.

## 5. Модуль частот (Анализ FFT)

### Разрешение — 512 / 1024 / 2048
RU: Разрешение — размер окна анализа (FFT). Частотный шаг = частота дискретизации / размер окна: при 44100 Гц и окне 1024 шаг ~43 Гц, при 2048 — ~21.5 Гц. Больше окно — точнее видно частоты, но «размазаннее» по времени; меньше — быстрее реагирует, но частоты грубее. Компромисс Найквиста–Габора: точность по частоте и по времени — взаимоисключающие.
EN: Resolution is the analysis window size (FFT). Frequency step = sample rate / window: at 44100 Hz and window 1024 the step is ~43 Hz; at 2048 it is ~21.5 Hz. Larger window — finer frequency detail, coarser time localization; smaller — the opposite. This is the time–frequency trade-off (Gabor limit).

### Окно — Hann / Hamming / Blackman
RU: Окно анализа сглаживает края отрезка перед FFT, иначе спектр «течёт» по частотам (спектральная утечка). Hann — универсальное окно: мягкие края, умеренная утечка. Hamming чуть меньше давит ближайшие соседние частоты. Blackman сильнее всех гасит дальние утечки — для тихих компонентов рядом с громкими. Меняй окно, если видишь «призрачные» пики.
EN: The analysis window tapers the edges before FFT; without it the spectrum «leaks» across frequencies (spectral leakage). Hann — universal: soft edges, moderate leakage. Hamming suppresses immediate side lobes slightly better. Blackman kills distant leakage hardest — best for faint components next to loud ones. Switch windows if you see ghost peaks.

### Авто-усиление (FFT-экран)
RU: Поднимает громкость записи ровно до −1 дБFS одним тапом: самый громкий пик становится −1 дБ, всё остальное пропорционально вырастает. Запас 1 дБ защищает от клиппинга при дальнейших эффектах. Если запись уже громче −1 дБ — кнопка честно сообщит и ничего не изменит. После применения звук возвращается в редактор: волна и спектр пересчитываются, правка попадает в журнал.
EN: Raises the recording to −1 dBFS in one tap: the loudest peak becomes −1 dB and everything scales proportionally. The 1 dB headroom protects against clipping in later steps. If the recording is already above −1 dB, the button reports it and changes nothing. The processed audio returns to the editor: waveform and spectrum refresh, the edit is counted in the history.

### Авто-срез (FFT-экран)
RU: Мягкий лимитер: всё, что тише −1 дБ, остаётся без изменений; пики выше −1 дБ плавно прижимаются (tanh-сжатие) — без щелчков и резких искажений. Звук не клиппируется: форма пика сглаживается, а не рубится. Если пиков выше −1 дБ нет — кнопка скажет, что срезать нечего. Результат возвращается в редактор как новая версия записи.
EN: A soft limiter: everything below −1 dB stays untouched; peaks above −1 dB are smoothly tamed (tanh compression) — no clicks, no hard distortion. Nothing gets clipped: peak shape is rounded, not chopped. If no peaks exceed −1 dB, the button reports there is nothing to clip. The result returns to the editor as a new version of the recording.

### Спектр мощности и децибелы
RU: Спектр показывает энергию каждой частоты в дБ. 0 дБ — максимум шкалы, −40 дБ — энергия в 10 000 раз слабее максимума (логарифм!). Спектр усредняется по многим окнам записи (до 24), поэтому случайные всплески сглаживаются, устойчивые частоты остаются. Пиковые частоты — это устойчивые максимумы спектра: для голоса это основной тон и его гармоники (обертоны).
EN: The spectrum shows the energy of each frequency in dB. 0 dB is the scale top; −40 dB means 10 000× weaker energy (it is logarithmic). The spectrum averages up to 24 windows of the recording, so random bursts smooth out and steady tones remain. Peaks are stable maxima: for speech these are the fundamental tone and its harmonics.

### EQ-кривая поверх спектра
RU: Жёлтая кривая — интерактивная EQ-сетка: тяни точку вверх или вниз, чтобы задать подъём или ослабление соответствующей частоты. Кривая — это заготовка будущего эквалайзера: сейчас она показывает твоё намерение, применение — следующим шагом.
EN: The yellow curve is an interactive EQ map: drag a point up or down to boost or cut that frequency. The curve is the future equalizer's draft: today it shows your intent; applying it comes next.

### Обновить / авто-обновление
RU: «Обновить» пересчитывает спектр по текущей записи — после каждой обработки спектр меняется, так что сравнение «до/после» честное. Спектр статичной записи не меняется со временем, поэтому авто-обновление работает только в демо-режиме; для записи обновляй вручную (подсказка показывается рядом с переключателем). В демо-режиме (без аудио) кривая синтетическая и помечена бейджем «Демо».
EN: «Refresh» recomputes the spectrum for the current recording — after each effect the spectrum changes, so before/after comparison is honest. A static recording's spectrum does not drift, so auto-refresh runs only in demo mode; for a recording refresh manually (the hint is shown next to the switch). In demo mode (no audio) the curve is synthetic and marked with a «Demo» badge.

## 6. Уровни и таймлайн

### Индикатор тишины на таймлайне
RU: Тихие участки (тише ~−40 дБ от пика) подсвечиваются на таймлайне — ориентир для обрезки и для пауз в речи. Порог фиксированный; точную настройку порога даёт «Обрезка тишины».
EN: Quiet regions (below ~−40 dB relative to peak) are highlighted on the timeline — a guide for trimming and speech pauses. The marker threshold is fixed; fine control lives in Trim.

### Спектр в редакторе (полосы)
RU: Компактный спектр в редакторе — пять полос: низ (до 250 Гц), середина (250 Гц–1 кГц), верхняя середина (1–4 кГц), высокие (4–12 кГц), крайние высокие (12+ кГц). Он быстро показывает, где энергия, но детали — только в модуле частот.
EN: The editor's compact spectrum has five bands: low (≤250 Hz), mid (250 Hz–1 kHz), upper mid (1–4 kHz), high (4–12 kHz), very high (12+ kHz). It shows where the energy is; detail lives in the frequency module.

## 7. Фото-редактор (научная база операций)

### Яркость / Brightness
RU: Яркость сдвигает яркость всех пикселей одновременно (сложение). Не меняет контраст: тёмные и светлые поднимаются одинаково.
EN: Brightness adds a constant to all pixels; contrast is preserved (dark and light shift equally).

### Контраст / Contrast
RU: Контраст растягивает (или сжимает) гистограмму вокруг середины: тёмные темнее, светлые светлее. Слишком сильный контраст «съедает» детали в тенях и светах.
EN: Contrast stretches (or compresses) the histogram around mid-gray: darks get darker, lights lighter. Too much contrast clips shadow and highlight detail.

### Сатурация / Saturation
RU: Сатурация управляет насыщенностью цвета: 0 — чёрно-белое, 100 — исходные цвета, выше — усиление цвета. Технически: масштабируется цветовая составляющая (хрома), яркостная не трогается.
EN: Saturation scales the chroma component: 0 — black & white, 100 — original, above — richer color. Luma is untouched.

### Резкость / Sharpness
RU: Резкость усиливает границы: рядом с перепадом яркости светлую сторону чуть подсвечивают, тёмную затемняют (маска нерезкости). Не создаёт деталей, которых нет — лишь подчёркивает существующие; при переборе появляются «ореолы».
EN: Sharpening enhances edges (unsharp mask): near brightness transitions the light side brightens and the dark side darkens. It emphasizes existing detail, it does not create new; overdone, it produces halos.

### Шумоподавление (фото)
RU: Сглаживание шума усредняет соседние пиксели (или медианой). Шум уходит, но мелкие детали тоже — поэтому сила — компромисс.
EN: Denoising averages (or medians) neighboring pixels. Noise drops, fine detail drops too — strength is a trade-off.

### Поворот и отражение
RU: Поворот пересчитывает каждый пиксель на новую позицию с интерполяцией (небольшое размытие при произвольных углах). Отражение — точная перестановка пикселей без потерь.
EN: Rotation resamples pixels with interpolation (slight softening at arbitrary angles). Mirroring is an exact pixel permutation — lossless.

### Детекция лиц (Фото AI) — UltraFace RFB-320 (v21, 01.01.2027)
RU: Кадры, снятые камерой, проверяет настоящая нейросеть детекции лиц: UltraFace RFB-320, 1,2 МБ, лицензия MIT. Модель обучена на датасете WIDER FACE и находит лица в кадре за один проход; работает прямо на телефоне, без интернета. У каждой находки — процент уверенности модели (порог 70%); кадры без лиц помечаются «Пусто». Если запись не удалась и кадры не сохранились, приложение честно скажет об этом и предложит попробовать снова — никаких выдуманных данных. Ограничение: модель находит именно лица — цифры и буквы на кадрах она не размечает. В Настройках блок «AI движок фото» показывает параметры модели: UltraFace RFB-320, вход 320 × 240, класс «лицо», 1,2 МБ (вшита в приложение).
EN: Camera frames are checked by a real face detection network: UltraFace RFB-320, 1.2 MB, MIT license. Trained on the WIDER FACE dataset, it finds faces in one pass, fully on-device. Each detection shows the model's confidence (threshold 70%); frames without faces are marked «None». If a capture fails and no frames are saved, the app tells you honestly and offers to try again — no made-up data. Limitation: the model detects faces only — digits and letters are not annotated. In Settings, the «AI Photo Engine» block shows the model's parameters: UltraFace RFB-320, input 320 × 240, class «face», 1.2 MB (embedded in the app).

---

### План проекта в Настройках (v23, 01.01.2027)
RU: В Настройках есть блок «План проекта»: три раздела (Фото AI, Аудио, Общее) и список шагов с отметками «Готово» (зелёная), «Сейчас» (жёлтая) и «Ждёт» (серая). Сверху — счётчик «Готово: X из Y» и полоса прогресса. Свежая версия подтягивается при открытии настроек и по кнопке «Обновить»; если сети нет, показывается сохранённая или вшитая копия (это указано внизу блока). План обновляется при каждом шаге вместе с приложением.
EN: The Settings screen has a «Project Plan» block: three sections (Photo AI, Audio, General) with steps marked Done (green), Now (yellow) and Queued (grey). On top — a «Done: X of Y» counter and a progress bar. The fresh version is pulled when Settings open and via the Refresh button; without network the saved or built-in copy is shown (stated at the bottom of the block). The plan is updated with every step together with the app.

---

## 8. Как пользоваться справочником
- Каждый текст при подключении в UI переносится в i18n: ключи `info.<настройка>`, ru и en симметрично (I18N PASS обязателен).
- Тексты не упоминая чужих приложений, числовые значения сверяем с EFFECTS (EffectsRack.tsx) — при изменении диапазонов править здесь же.
- Новые настройки: сначала запись сюда, потом код. Правило уровня 2 «Инструкция по применению» — для каждой настройки обязательно.
