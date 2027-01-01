import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { useLanguage } from '@/hooks/useLanguage';

// Инструкция по применению обновляется при каждом изменении приложения.
// GUIDE_VERSION пишется в шапке экрана — пользователь видит актуальность.
const GUIDE_VERSION = 'v32 · 02.01.2027';

interface GuideSection {
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
  title: string;
  items: string[];
}

const GUIDE_RU: GuideSection[] = [
  {
    icon: 'rocket-launch',
    color: '#58A6FF',
    title: 'С ЧЕГО НАЧАТЬ (главный экран)',
    items: [
      '«Быстрый старт» — готовые пресеты записи: «Запустить сессию» включает сигнал из динамика и сразу пишет микрофон, затем открывает Студию, где запись уже идёт; после остановки запись попадает в библиотеку. «Радио-сканер»: два источника — «Банка (офлайн)» (5 синтетических станций-псевдоголосов, куски в случайном порядке; синтетика, не настоящий язык) и «Интернет-радио» (микс из 1–3 живых станций одновременно; перед включением канала идёт проверка его доступности, канал без ответа сменяется соседним; нужен интернет, при мелком шаге возможны паузы). Шаг переключения — ползунок 100–500 мс, меняется и до, и во время записи.',
      '«Импорт медиа» — загрузить свой аудиофайл с телефона.',
      '«Записать микрофон» — обычная запись голоса или окружения.',
      '«Записать AUX» — запись с внешнего источника.',
      'При первом запуске записи приложение попросит разрешение на микрофон — нужно разрешить.',
    ],
  },
  {
    icon: 'mic',
    color: '#3FB950',
    title: 'ЗАПИСЬ И ОСТАНОВКА',
    items: [
      'Во время записи монитор показывает живую волну сигнала за последние секунды и пик-метр с уровнем в дБ.',
      'Нажми «Стоп» — запись сохранится и появится в разделе «Аудио» → «Библиотека».',
      'Если уровень не двигается — проверь, что микрофон не занят другим приложением.',
    ],
  },
  {
    icon: 'speed',
    color: '#A371F7',
    title: 'БЫСТРЫЙ СТАРТЕР (4 профиля)',
    items: [
      '«Охота на призраки» — сессия с фильтрами под слабые сигналы.',
      '«Радио-сканер» — сессия для работы с эфиром: 22 живые интернет-станции (16 речевых: английский, немецкий, австрийский, нидерландский, испанский, китайский, гонконгский) и «банка» офлайн; микс до 8 каналов одновременно.',
      '«Научный» — контролируемая среда (розовый шум) для калиброванных замеров.',
      '«Очистка голоса» — запись речи с последующей AI-обработкой.',
      '«Запустить сессию» включает запись микрофона с выбранным профилем. Кнопка на время старта показывает «Запускаем…» и блокируется — одно нажатие достаточно, повторные не нужны.',
      'Чтобы остановить: «Перейти в студию» → главный экран → «Стоп». Запись уйдёт в Библиотеку.',
    ],
  },
  {
    icon: 'folder-open',
    color: '#58A6FF',
    title: 'БИБЛИОТЕКА ЗАПИСЕЙ',
    items: [
      'Нажми на карточку — откроется редактор этой записи.',
      'Иконка «стрелка» на карточке — экспорт сессии.',
      'Иконка «корзина» на карточке — удалить эту запись. Приложение спросит подтверждение — случайное удаление невозможно.',
      '«Выбрать» (вверху) — отметить несколько записей и удалить их одним действием.',
      'Долгое нажатие на карточку тоже включает режим выбора.',
      'Записи сохраняются между запусками приложения — не пропадут после перезапуска.',
    ],
  },
  {
    icon: 'graphic-eq',
    color: '#D29922',
    title: 'РЕДАКТОР ЗВУКА',
    items: [
      '«Play» запускает воспроизведение. Если запись не открылась, сверху появится подсказка с кнопкой «Повторить».',
      'Кнопки зума увеличивают и сдвигают таймлайн; выделение региона — свайпом по волне.',
      'Волна таймлайна рисуется по настоящей форме звука: каждый пиксель — своя колонка с реальным пиком, тишина — тонкая линия. При зуме видно срез звука, как в профессиональных редакторах.',
      'Эквалайзер — плавная кривая без разрывов: тяни круглые точки вверх и вниз, кривая перестраивается в реальном времени.',
      'В графическом виде — столбики-полоски с ручками и огибающей: тянешь столбик — меняется полоса частот.',
      'Вкладка «Эффекты» сгруппирована в три карточки: «Правка» (вырезка, обрезка тишины, реверс, скорость, затухание), «Звук» (усиление, нормализация) и «Ещё» (питч, эквалайзер, компрессор, гейт, реверб). Карточка раскрывается тапом; выбор запоминается до конца сессии. Отменить и Повторить — круглые иконки внизу слева, рядом со счётчиком правок; волна таймлайна стала выше — выделения делаются точнее.',
      'Переключатель «Классика / Нейро-модель» в AI-карточке выбирает обработчик очистки.',
      'Список «Изученные профили» разворачивается и сворачивается тапом; при закрытии карточки он сворачивается обратно.',
      'Тап по профилю переставляет ползунки «Сила» и «Сохранение голоса» на его настройки; звук чистится по этим ползункам.',
      '«Классика» — спектральное вычитание шума: работает по ползункам «Сила» и «Сохранение голоса» и по выбранному профилю.',
      '«Нейро-модель» — настоящая нейросеть (GTCRN: 48 тысяч параметров, файл 523 КБ), обученная отличать речь от шума. Работает полностью на устройстве, без интернета.',
      'Особенность нейро-модели: полоса до 8 кГц — верхние шипящие и «воздух» записи сужаются, голос остаётся естественным.',
      '«Сила шумоподавления» в нейро-режиме задаёт смесь: 100% — чистый результат модели, ниже — подмешивается исходный звук.',
      '«Нейро-модель» после очистки сама выравнивает громкость до −1 дБ: тихая запись звучит громче и ровнее — без кнопок и настроек. «Классика» громкость не меняет.',
      'Нажми «Очистить звук» — обработка идёт по кадрам с индикатором прогресса, затем результат открывается в редакторе: сравни на слух.',
      'Экспорт — формат WAV или MP3 выбирается в Настройках.',
      'Вкладки и настройки редактора сохраняются автоматически — при повторном открытии всё на месте.',
    ],
  },
  {
    icon: 'equalizer',
    color: '#3FB950',
    title: 'ЧАСТОТНЫЙ АНАЛИЗ',
    items: [
      'Отдельный экран анализа частот: сплошная кривая спектра, пиковые частоты и EQ-кривая поверх.',
      'Открывается из вкладки «Аудио».',
    ],
  },
  {
    icon: 'photo-camera',
    color: '#F0D030',
    title: 'ФОТО-AI И ФОТОРЕДАКТОР',
    items: [
      'Загрузка фото и анализ на вкладке «Фото AI».',
      'Анализ сохраняется вместе с записью: откроешь её позже — результат на месте.',
      'Если камера занята или не запустилась — приложение объяснит это понятным сообщением вместо ошибки.',
      'Кадры с камеры проверяет настоящая нейросеть детекции лиц: UltraFace RFB-320, 1,2 МБ, работает прямо на телефоне.',
      'На превью кадра рядом с меткой честно пишется процент уверенности модели.',
      'Если запись не удалась и кадры не сохранились, приложение честно скажет об этом и предложит попробовать снова — никаких выдуманных данных.',
      'Фоторедактор: фильтры (Обычный, Моно, Сепия, Живой, Холодный, Тёплый, Нуар) и коррекции — яркость, контраст, насыщенность, резкость, шумоподавление.',
      'Картинку можно увеличивать двумя пальцами (пинч) и двигать; двойной тап — увеличение/сброс.',
      'Вкладка «Лица»: автопоиск или ручное выделение рамкой; список лиц прокручивается.',
      '«Ножницы» у лица вырезают его и кладут в набор «Лица» библиотеки фото.',
    ],
  },
  {
    icon: 'settings',
    color: '#8B949E',
    title: 'НАСТРОЙКИ',
    items: [
      'Язык: русский / английский. При переключении переводится весь экран, включая подписи блоков AI (Модель, Арх, Задержка и так далее).',
      'Формат экспорта: WAV (без потерь) или MP3 (компактный).',
      '«Сервер» — подключение к серверу на домашнем ПК (обмен моделями и обработка на компьютере).',
      '«Полный тест» в настройках сервера проверяет связь одним экраном: статус и время ответа.',
      '«Обучение AI на ПК» — пошаговая инструкция: как обучить свою модель на компьютере.',
      '«План проекта» — список шагов: что сделано, что делается, что осталось. Кнопка «Обновить» подтягивает свежую версию с сервера проекта.',
      '«Инструкция по применению» — этот экран.',
      '«О программе» — версия приложения, обратная связь, политика конфиденциальности, условия использования, лицензии и обработка данных.',
    ],
  },
  {
    icon: 'update',
    color: '#58A6FF',
    title: 'КАК ЭТА ИНСТРУКЦИЯ ОБНОВЛЯЕТСЯ',
    items: [
      'Инструкция обновляется вместе с приложением: после каждого изменения экранов и кнопок версия в шапке меняется.',
      'Если описание не совпадает с приложением — значит, у тебя установлена старая сборка: обнови приложение.',
    ],
  },
];

const GUIDE_EN: GuideSection[] = [
  {
    icon: 'rocket-launch',
    color: '#58A6FF',
    title: 'GETTING STARTED (Home tab)',
    items: [
      'Quick Start — ready-made recording presets: «Launch session» turns the signal on through the speaker and records the microphone right away, then opens the Studio where recording is already running; after you stop it, the recording lands in the Library. «Radio Scan»: two sources — «Canned (offline)» (5 synthetic pseudo-voice stations, chunks in random order; synthetic, not a real language) and «Internet radio» (a mix of 1–3 live stations at once; each channel is checked for availability before it joins, an unresponsive channel gets replaced; needs internet, at small steps expect pauses). Scan step — a slider 100–500 ms, changeable before and during a session.',
      'Import Media — load your own audio file from the phone.',
      'Record Microphone — record your voice or surroundings.',
      'Record AUX — record from an external source.',
      'On the first recording the app asks for microphone permission — allow it.',
    ],
  },
  {
    icon: 'mic',
    color: '#3FB950',
    title: 'RECORDING AND STOP',
    items: [
      'While recording, the monitor shows a live waveform of the last seconds and a peak meter with the level in dB.',
      'Press Stop — the recording is saved and appears in Audio → Library.',
      'If the level does not move, check that the microphone is not used by another app.',
    ],
  },
  {
    icon: 'speed',
    color: '#A371F7',
    title: 'QUICK STARTER (4 presets)',
    items: [
      'Ghost Hunt — a session tuned for weak signals.',
      'Radio Scan — a session for radio-ether work: 22 live internet stations (16 speech: EN, DE, AT, NL, ES, CN, HK) plus offline mode, a mix of up to 8 channels at once.',
      'Scientific — controlled environment (pink noise) for calibrated measurements.',
      'Voice Clean — speech recording with AI processing afterwards.',
      'Launch Session starts microphone recording with the chosen profile. While the start is in progress the button shows Starting… and is blocked — one tap is enough, extra taps are not needed.',
      'To stop: Go to Studio → Home tab → Stop. The recording goes to the Library.',
    ],
  },
  {
    icon: 'folder-open',
    color: '#58A6FF',
    title: 'RECORD LIBRARY',
    items: [
      'Tap a card to open that recording in the editor.',
      'The share icon on a card exports the session.',
      'The trash icon on a card deletes that recording. The app asks for confirmation — accidental deletion is impossible.',
      'Select (top) — mark several recordings and delete them in one action.',
      'Long-press on a card also enables selection mode.',
      'Recordings survive app restarts — they are saved between launches.',
    ],
  },
  {
    icon: 'graphic-eq',
    color: '#D29922',
    title: 'AUDIO EDITOR',
    items: [
      'Play starts playback. If a recording fails to open, a hint with a Retry button appears on top.',
      'Zoom buttons enlarge and shift the timeline; drag across the wave to select a region.',
      'Equalizer — a smooth curve without gaps: drag the round points up and down, the curve rebuilds in real time.',
      'In the graphic view — bar-style sliders with an envelope: drag a bar to change its frequency band.',
      'The Effects tab is grouped into three cards: «Editing» (cut, trim silence, reverse, speed, fade), «Sound» (amplify, normalize) and «More» (pitch, equalizer, compressor, gate, reverb). Tap a card to expand it; the choice is remembered for the session. Undo and Redo are round icons at the bottom left, next to the edits counter; the timeline wave is taller for more precise selections.',
      'The «Classic / Neural» switch in the AI card chooses the cleanup processor.',
      'The «Learned profiles» list expands and collapses with a tap; closing the card collapses it back.',
      'Tapping a profile sets the Strength and Voice Preserve sliders to its settings; cleaning uses those sliders.',
      '«Classic» — spectral noise subtraction: driven by the Strength and Voice Preserve sliders and the selected profile.',
      '«Neural» — a real neural network (GTCRN: 48 thousand parameters, 523 KB file) trained to separate speech from noise. Runs fully on-device, offline.',
      'Neural model note: band up to 8 kHz — high sibilance and the «air» of the recording narrow, while the voice stays natural.',
      '«Neural» levels the volume automatically after cleanup, up to −1 dB: a quiet recording sounds louder and steadier — no buttons, no settings. «Classic» leaves volume untouched.',
      'Denoise Strength in neural mode sets the blend: 100% — pure model output, lower — mixed with the original sound.',
      'Tap «Clean sound» — frame-by-frame processing with a progress bar; the result then opens in the editor: compare by ear.',
      'Export — WAV or MP3 format is chosen in Settings.',
      'Editor tabs and settings are saved automatically — reopening restores everything.',
    ],
  },
  {
    icon: 'equalizer',
    color: '#3FB950',
    title: 'FREQUENCY ANALYSIS',
    items: [
      'A dedicated frequency-analysis screen: a continuous spectrum curve, peak frequencies and an EQ curve on top.',
      'Opened from the Audio tab.',
    ],
  },
  {
    icon: 'photo-camera',
    color: '#F0D030',
    title: 'PHOTO AI AND PHOTO EDITOR',
    items: [
      'Load photos and analyze them on the Photo AI tab.',
      'Analysis is saved with the recording — open it later and the results are there.',
      'If the camera is busy or fails to start, the app shows a clear message instead of an error.',
      'Camera frames are checked by a real face detection network: UltraFace RFB-320, 1.2 MB, running on the device.',
      'Frame previews show the confidence percentage reported by the model.',
      'If a capture fails and no frames are saved, the app tells you honestly and offers to try again — no made-up data.',
      'Photo editor: filters (Normal, Mono, Sepia, Vivid, Cool, Warm, Noir) and adjustments — brightness, contrast, saturation, sharpen, denoise.',
      'Zoom the picture with two fingers (pinch) and pan it; double tap zooms in / resets.',
      'Faces tab: auto-detect or manual frame selection; the faces list scrolls.',
      'Scissors on a face cuts it out and saves it to the Faces set in the photo library.',
    ],
  },
  {
    icon: 'settings',
    color: '#8B949E',
    title: 'SETTINGS',
    items: [
      'Language: Russian / English. Switching translates the whole screen, including AI block labels (Model, Arch, Latency and so on).',
      'Export format: WAV (lossless) or MP3 (compact).',
      'Server — connect to the server on your home PC (model exchange and PC-side processing).',
      'Full Test in server settings checks the connection on one screen: status and response time.',
      'AI Training on PC — step-by-step guide for training your own model on a computer.',
      'Project Plan — a list of steps: done, in progress, remaining. The Refresh button pulls the latest version from the project server.',
      'User Guide — this screen.',
      'About — app version, feedback, privacy policy, terms of use, licenses and data processing.'
    ],
  },
  {
    icon: 'update',
    color: '#58A6FF',
    title: 'HOW THIS GUIDE IS UPDATED',
    items: [
      'The guide is updated together with the app: after every change to screens and buttons the version in the header changes.',
      'If the description does not match the app, you have an older build — update the app.',
    ],
  },
];


// Чипы-иконки: если пункт инструкции описывает реальную кнопку приложения,
// перед текстом рисуется мини-иконка этой кнопки в её настоящем цвете.
// Порядок важен: более конкретные фразы проверяются первыми.
type GuideChip = { icon: keyof typeof MaterialIcons.glyphMap; color: string };
const GUIDE_CHIPS: Array<[string, GuideChip]> = [
  ['Классика / Нейро-модель', { icon: 'psychology', color: '#A371F7' }],
  ['Classic / Neural', { icon: 'psychology', color: '#A371F7' }],
  ['«Классика»', { icon: 'tune', color: '#3FB950' }],
  ['Classic —', { icon: 'tune', color: '#3FB950' }],
  ['«Нейро-модель»', { icon: 'memory', color: '#8B949E' }],
  ['Neural Model', { icon: 'memory', color: '#8B949E' }],
  ['«Очистить звук»', { icon: 'auto-fix-high', color: '#58A6FF' }],
  ['Clean Sound', { icon: 'auto-fix-high', color: '#58A6FF' }],
  ['«AI Очистка»', { icon: 'psychology', color: '#A371F7' }],
  ['AI Clean', { icon: 'psychology', color: '#A371F7' }],
  ['«Сила шумоподавления»', { icon: 'tune', color: '#58A6FF' }],
  ['noise suppression', { icon: 'tune', color: '#58A6FF' }],
  ['«Play»', { icon: 'play-arrow', color: '#58A6FF' }],
  ['Play starts playback', { icon: 'play-arrow', color: '#58A6FF' }],
  ['Кнопки зума', { icon: 'zoom-in', color: '#58A6FF' }],
  ['Zoom buttons', { icon: 'zoom-in', color: '#58A6FF' }],
  ['Эквалайзер', { icon: 'equalizer', color: '#58A6FF' }],
  ['Equalizer', { icon: 'equalizer', color: '#58A6FF' }],
  ['Экспорт —', { icon: 'file-download', color: '#58A6FF' }],
  ['Export —', { icon: 'file-download', color: '#58A6FF' }],
  ['«Стоп»', { icon: 'stop', color: '#F85149' }],
  ['Press Stop', { icon: 'stop', color: '#F85149' }],
  ['«Записать микрофон»', { icon: 'mic', color: '#F85149' }],
  ['Record Microphone', { icon: 'mic', color: '#F85149' }],
  ['«Записать AUX»', { icon: 'settings-input-component', color: '#F85149' }],
  ['Record AUX', { icon: 'settings-input-component', color: '#F85149' }],
  ['«Запустить сессию»', { icon: 'play-circle-filled', color: '#F85149' }],
  ['Launch Session', { icon: 'play-circle-filled', color: '#F85149' }],
  ['«Перейти в студию»', { icon: 'graphic-eq', color: '#58A6FF' }],
  ['Go to Studio', { icon: 'graphic-eq', color: '#58A6FF' }],
  ['«Импорт медиа»', { icon: 'file-upload', color: '#58A6FF' }],
  ['Import Media', { icon: 'file-upload', color: '#58A6FF' }],
  ['«Быстрый старт»', { icon: 'rocket-launch', color: '#A371F7' }],
  ['Quick Start', { icon: 'rocket-launch', color: '#A371F7' }],
  ['«Выбрать»', { icon: 'check-circle', color: '#58A6FF' }],
  ['Select (top)', { icon: 'check-circle', color: '#58A6FF' }],
  ['«корзина»', { icon: 'delete-outline', color: '#F85149' }],
  ['trash icon', { icon: 'delete-outline', color: '#F85149' }],
  ['«стрелка»', { icon: 'ios-share', color: '#58A6FF' }],
  ['share icon', { icon: 'ios-share', color: '#58A6FF' }],
  ['«Сервер»', { icon: 'cloud', color: '#8B949E' }],
  ['«Полный тест»', { icon: 'check-circle', color: '#3FB950' }],
  ['Full Test', { icon: 'check-circle', color: '#3FB950' }],
  ['«Обучение AI на ПК»', { icon: 'memory', color: '#8B949E' }],
  ['Train AI on PC', { icon: 'memory', color: '#8B949E' }],
  ['«Лица»', { icon: 'face', color: '#F0D030' }],
  ['Faces tab', { icon: 'face', color: '#F0D030' }],
  ['«Ножницы»', { icon: 'content-cut', color: '#F0D030' }],
  ['Scissors', { icon: 'content-cut', color: '#F0D030' }],
];
const chipFor = (text: string): GuideChip | null => {
  for (const [needle, chip] of GUIDE_CHIPS) if (text.includes(needle)) return chip;
  return null;
};

export default function UserGuideScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { language } = useLanguage();
  const isRu = language !== 'en';
  const sections = isRu ? GUIDE_RU : GUIDE_EN;
  const headerTitle = isRu ? 'Инструкция по применению' : 'User Guide';
  const headerSubtitle = isRu ? 'SpectrAI — подробный справочник' : 'SpectrAI — detailed reference';

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <PressableWrapper onBack={router.back} />
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{headerTitle}</Text>
          <Text style={styles.headerSubtitle}>{headerSubtitle}</Text>
        </View>
        <View style={styles.versionBadge}>
          <Text style={styles.versionText}>{GUIDE_VERSION}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {sections.map((section, idx) => (
          <View key={idx} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconCircle, { backgroundColor: `${section.color}18` }]}>
                <MaterialIcons name={section.icon} size={20} color={section.color} />
              </View>
              <Text style={[styles.cardTitle, { color: section.color }]}>{section.title}</Text>
            </View>
            {section.items.map((item, i) => {
              const chip = chipFor(item);
              return (
                <View key={i} style={styles.itemRow}>
                  {chip ? (
                    <View style={[styles.chipIcon, { backgroundColor: `${chip.color}20` }]}>
                      <MaterialIcons name={chip.icon} size={13} color={chip.color} />
                    </View>
                  ) : (
                    <View style={[styles.bullet, { backgroundColor: section.color }]} />
                  )}
                  <Text style={styles.itemText}>{item}</Text>
                </View>
              );
            })}
          </View>
        ))}

        <View style={styles.footerSpace} />
      </ScrollView>
    </View>
  );
}

function PressableWrapper({ onBack }: { onBack: () => void }) {
  return (
    <Pressable onPress={onBack} hitSlop={12} style={styles.backBtn}>
      <MaterialIcons name="arrow-back" size={22} color={colors.textPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1, borderBottomColor: colors.surfaceBorder,
  },
  backBtn: { padding: 4 },
  headerCenter: { flex: 1 },
  headerTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: '700' },
  headerSubtitle: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  versionBadge: {
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 10, backgroundColor: colors.surfaceElevated,
    borderWidth: 1, borderColor: colors.surfaceBorder,
  },
  versionText: { color: colors.accentPrimary, fontSize: 9, fontWeight: '700', fontFamily: 'monospace' },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, gap: spacing.md },
  card: {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.md, borderWidth: 1, borderColor: colors.surfaceBorder, gap: spacing.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4 },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { flex: 1, fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  itemRow: { flexDirection: 'row', gap: spacing.sm + 2, alignItems: 'flex-start' },
  bullet: {
    width: 6, height: 6, borderRadius: 3, marginTop: 6, opacity: 0.8,
  },
  itemText: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, flex: 1 },
  chipIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  footerSpace: { height: spacing.xl },
});
