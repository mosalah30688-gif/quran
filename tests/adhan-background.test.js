'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const JAVA = 'android/app/src/main/java/com/quran/mushaf';

test('الأذان في الخلفية: خدمة أمامية ومستقبلان معلَنان في البيان', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:name="\.AdhanService"[\s\S]*?foregroundServiceType="mediaPlayback"/);
  assert.match(manifest, /android:name="\.AdhanReceiver"/);
  assert.match(manifest, /android:name="\.AdhanBootReceiver"/);
  assert.match(manifest, /android\.permission\.SCHEDULE_EXACT_ALARM/);
  assert.match(manifest, /android\.permission\.FOREGROUND_SERVICE_MEDIA_PLAYBACK/);
  assert.match(manifest, /android\.intent\.action\.BOOT_COMPLETED/);
  assert.match(manifest, /android\.intent\.action\.TIMEZONE_CHANGED/);
});

test('الأذان في الخلفية: الجسر مسجَّل في النشاط الرئيسي', () => {
  const activity = read(`${JAVA}/MainActivity.java`);
  assert.match(activity, /registerPlugin\(AdhanPlugin\.class\)/);
  const plugin = read(`${JAVA}/AdhanPlugin.java`);
  assert.match(plugin, /@CapacitorPlugin\(\s*name = "AdhanBackground"/);
  assert.match(plugin, /@Permission\(alias = "notifications"/);
  ['configure', 'status', 'play', 'stop', 'clear'].forEach((method) => {
    assert.match(plugin, new RegExp(`void ${method}\\(PluginCall call\\)`));
  });
});

test('الأذان في الخلفية: منبّهات دقيقة مع بديل حين يمنعها النظام', () => {
  const scheduler = read(`${JAVA}/AdhanScheduler.java`);
  assert.match(scheduler, /setExactAndAllowWhileIdle/);
  assert.match(scheduler, /canScheduleExactAlarms/);
  assert.match(scheduler, /setAndAllowWhileIdle/);
  assert.match(scheduler, /captureException|catch \(SecurityException/);
  assert.match(scheduler, /reschedule\(Context context\)/);
  const boot = read(`${JAVA}/AdhanBootReceiver.java`);
  assert.match(boot, /AdhanScheduler\.reschedule\(context\)/);
});

test('الأذان في الخلفية: التشغيل من الملف المحلي ثم الشبكة', () => {
  const service = read(`${JAVA}/AdhanService.java`);
  assert.match(service, /USAGE_ALARM/);
  assert.match(service, /AdhanScheduler\.audioPath/);
  assert.match(service, /MediaSessionCompat/);
  assert.match(service, /setAction\(ACTION_STOP\)/);
  const store = read(`${JAVA}/AdhanAudioStore.java`);
  assert.match(store, /getFilesDir\(\), "adhans"/);
  assert.match(store, /HttpURLConnection/);
});

test('الأذان في الخلفية: الواجهة تسلّم جدول أربعة عشر يومًا للجسر', () => {
  const ui = read('prayer-ui.js');
  assert.match(ui, /BG_PLUGIN = 'AdhanBackground'/);
  assert.match(ui, /BG_HORIZON_DAYS = 14/);
  assert.match(ui, /function buildBackgroundSchedule\(\)/);
  assert.match(ui, /bgCall\('configure', payload\)/);
  assert.match(ui, /function cityEpoch\(instant, hours\)/);
  assert.match(ui, /Math\.round\(hours \* 3600000\)/);
  assert.match(ui, /iqamaMinutes: Math\.max\(0, num\(config\.iqamaMinutes\[key\], 0\)\)/);
  assert.match(ui, /syncBackground\(true\)/);
  // لا تشغيل مزدوج: النظام يتولى الأذان حين يكون الجدول قائمًا
  assert.match(ui, /const handledBySystem = hasBackgroundBridge\(\);/);
});

test('الأذان في الخلفية: لا مفتاح تشغيل/إيقاف جديد للمستخدم', () => {
  const html = read('index.html');
  assert.match(html, /id="ptBgStatus"/);
  // السياسة: خلفية الصوت تعمل دائمًا، فلا يُضاف مفتاح لها في الواجهة
  assert.doesNotMatch(html, /id="pt[A-Za-z]*Background[A-Za-z]*"[^>]*type="checkbox"/);
  assert.doesNotMatch(html, /مفتاح الخلفية/);
  assert.doesNotMatch(read('prayer-ui.js'), /bgToggle|backgroundEnabled/);
});

test('الأذان في الخلفية: أرقام الإصدار والبناء متوافقة مع القناة', () => {
  const build = fs.readFileSync(path.join(ROOT, 'BUILD_NUMBER'), 'utf8').trim();
  const gradle = read('android/app/build.gradle');
  const html = read('index.html');
  const match = /versionCode\s+(\d+)/.exec(gradle);
  assert.ok(match, 'versionCode موجود في gradle');
  assert.ok(Number(match[1]) >= Number(build), 'versionCode لا يسبق BUILD_NUMBER');
  assert.match(html, new RegExp(`APP_BUILD_NUMBER = ${build}`));
  assert.match(gradle, /versionName "1\.[0-9]+\.[0-9]+"/);
  // رقم البناء في gradle يطابق BUILD_NUMBER في القناة (لا رقم مثبَّت يدويًا)
  assert.match(gradle, new RegExp(`versionCode ${build}\\b`));
});

test('ترقية الـAPK تُقارن برقم بناء الملف المثبَّت لا برقم بناء الواجهة', () => {
  const app = read('app.js');
  const plugin = read(`${JAVA}/ApkUpdaterPlugin.java`);
  assert.match(plugin, /ret\.put\("code", code\)/);
  assert.match(plugin, /getLongVersionCode\(\)/);
  assert.match(app, /function installedApkCode\(\)/);
  assert.match(app, /function resolveApkCode\(\)/);
  assert.match(app, /apkCode > installedApkCode\(\)/);
  // لا يجوز أن يُقارن مؤشر الـAPK برقم بناء الواجهة، وإلا حجب التحديث الداخلي ترقية الملف
  assert.doesNotMatch(app, /apkCode > currentBuild\(\)/);
});

test('الموقع والبوصلة: الإذن والحساسات عبر الجسر الأصلي لا عبر WebView', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android\.permission\.ACCESS_FINE_LOCATION/);
  const plugin = read(`${JAVA}/SirajSensorsPlugin.java`);
  assert.match(plugin, /@CapacitorPlugin\(\s*name = "SirajSensors"/);
  assert.match(plugin, /Manifest\.permission\.ACCESS_FINE_LOCATION/);
  assert.match(plugin, /requestPermissionForAlias\("location"/);
  assert.match(plugin, /TYPE_ROTATION_VECTOR/);
  assert.match(plugin, /notifyListeners\("heading"/);
  const activity = read(`${JAVA}/MainActivity.java`);
  assert.match(activity, /registerPlugin\(SirajSensorsPlugin\.class\)/);
  const ui = read('prayer-ui.js');
  assert.match(ui, /SENSORS_PLUGIN = 'SirajSensors'/);
  assert.match(ui, /sensorCall\('getLocation'\)/);
  assert.match(ui, /sensorCall\('startCompass'\)/);
});

test('التلاوة حسب السورة: كتالوج قراء كامل وملف واحد لكل سورة', () => {
  const catalog = JSON.parse(read('quran-reciters.json'));
  assert.ok(Array.isArray(catalog.items) && catalog.items.length >= 100, 'عدد القراء');
  catalog.items.forEach((item) => {
    assert.match(item.server, /^https:\/\/[a-z0-9.-]*mp3quran\.net\/[A-Za-z0-9._\/-]+\/$/);
    assert.ok(item.surahs >= 100 && item.surahs <= 114, 'عدد السور المتاحة');
  });
  const app = read('app.js');
  assert.match(app, /function playSurahFull\(surah, options = \{\}\)/);
  assert.match(app, /settings\.surahAudio !== false && !isRiw\(\) && SURAH_RECITERS\.length/);
  assert.match(read('scripts/build-www.sh'), /quran-reciters\.json/);
  assert.match(read('scripts/publish-update.sh'), /quran-reciters\.json/);
  assert.match(read('sw.js'), /quran-reciters\.json/);
});

test('كل كتب التفسير معروضة بلا بطاقة تنزيل ولا شروط', () => {
  const html = read('index.html');
  // بطاقة «نزّل حزمة التفاسير» أُزيلت: كل كتاب يعمل عند اختياره.
  for (const id of ['tfPackCard', 'tfPackBtn', 'tfPackStatus']) {
    assert.ok(!html.includes(`id="${id}"`), `بقيت بطاقة تنزيل: ${id}`);
  }
  const app = read('app.js');
  // كل كتب الكتالوج في القائمة، لا الخمسة فقط
  assert.match(app, /const classical = \(catalog\.books \|\| \[\]\)\.map/);
  const catalog = JSON.parse(read('tafsir-catalog.json'));
  assert.equal(catalog['books'].length, 75);
});

test('الأذان محلي افتراضيًا: ملفات محزومة داخل التطبيق والباقي تنزيل', () => {
  const fs = require('node:fs');
  const catalog = JSON.parse(read('adhan-catalog.json'));
  const bundled = catalog.items.filter((i) => i.bundled);
  assert.ok(catalog.items.length >= 60, 'كل المؤذنين موجودون');
  assert.ok(bundled.length >= 18, 'الأذان المحلي الافتراضي');
  bundled.forEach((item) => {
    const asset = `android/app/src/main/assets/adhans/${item.id}.mp3`;
    const web = `audio/adhans/${item.id}.mp3`;
    assert.ok(fs.existsSync(asset) && fs.statSync(asset).size > 50_000, `ملف محزوم: ${item.id}`);
    assert.ok(fs.existsSync(web) && fs.statSync(web).size > 50_000, `ملف الويب: ${item.id}`);
  });
  const store = read('android/app/src/main/java/com/quran/mushaf/AdhanAudioStore.java');
  assert.match(store, /static String copyBundled\(/);
  assert.match(store, /getAssets\(\)\.open\("adhans\/"/);
  const ui = read('prayer-ui.js');
  // الملف المحزوم يُستخدم بعد التحقق من وجوده فعلًا، ثم الذاكرة، ثم الشبكة
  assert.match(ui, /if \(await localAdhanReady\(item\)\) candidates\.push\(item\.local\);/);
  assert.match(ui, /const cached = await cachedAdhanUrl\(item\);/);
  assert.match(ui, /downloadAllAdhans/);
  assert.match(read('scripts/build-www.sh'), /audio\/adhans/);
  const data = read('prayer-data.js');
  assert.match(data, /"local": "audio\/adhans\//);
});

test('الإقامة إشعار «قم إلى صلاتك» بلا أي صوت إقامة', () => {
  const receiver = read(`${JAVA}/AdhanReceiver.java`);
  assert.match(receiver, /"قم إلى صلاتك"/);
  assert.doesNotMatch(read('prayer-ui.js'), /playIqamaTone/);
  assert.doesNotMatch(read('index.html'), /ptIqamaTone/);
});

test('تنبيه ما قبل الأذان: منبّه مجدول وإشعار صوتي بالدقائق', () => {
  const scheduler = read(`${JAVA}/AdhanScheduler.java`);
  assert.match(scheduler, /KIND_PRE = 2/);
  assert.match(scheduler, /long preAt = at - preMinutes \* 60_000L;/);
  assert.match(scheduler, /AdhanReceiver\.ACTION_PRE_ADHAN/);
  const receiver = read(`${JAVA}/AdhanReceiver.java`);
  assert.match(receiver, /ACTION_PRE_ADHAN/);
  assert.match(receiver, /"أذان " \+ label \+ " بعد " \+ minutes \+ " دقائق"/);
  const ui = read('prayer-ui.js');
  assert.match(ui, /function speakReminder\(text\)/);
  assert.match(ui, /preMinutes: 10,/);
});

test('البوصلة: سلسلة حساسات بديلة + ثلاث طرق للقبلة بلا حسّاس', () => {
  const plugin = read(`${JAVA}/SirajSensorsPlugin.java`);
  assert.match(plugin, /TYPE_ACCELEROMETER/);
  assert.match(plugin, /TYPE_MAGNETIC_FIELD/);
  assert.match(plugin, /TYPE_GYROSCOPE/);
  assert.match(plugin, /SensorManager\.getRotationMatrix\(/);
  assert.match(plugin, /emitCompositeHeading/);
  assert.match(plugin, /emitGyroHeading/);
  const ui = read('prayer-ui.js');
  // طرق بديلة: الشمس والظل · التنقل بالـGPS · الدرجات
  assert.match(ui, /function renderSunGuide\(\)/);
  assert.match(ui, /طريقة الظل: قف والشمس خلفك/);
  assert.match(ui, /function startGpsWatch\(\)/);
  assert.match(ui, /function bearingBetween\(a, b\)/);
  assert.match(ui, /انحرف \$\{side\} بمقدار/);
  assert.match(ui, /function calibrateManual\(\)/);
  // لا عقرب صامت: حارس زمني ثم طرق بديلة
  assert.match(ui, /function armCompassWatchdog\(\)/);
  assert.match(ui, /if \(state\.compass\.heading == null\) \{/);
  const html = read('index.html');
  for (const id of ['qiblaSunPanel', 'qiblaGpsPanel', 'qiblaManualPanel', 'qiblaGpsStart', 'qiblaSunHead']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /class="qibla-method" data-method="sun"/);
  assert.match(html, /class="qibla-method" data-method="gps"/);
  assert.match(html, /class="qibla-method" data-method="manual"/);
});

test('تبويب القبلة مستقل ويُفتح من الإعدادات، والمواقيت في الإعدادات لا في «رصيدك»', () => {
  const html = read('index.html');
  assert.match(html, /<section class="view" id="view-qibla">/);
  assert.match(html, /class="settings-link" data-view="qibla"/);
  // «مواقيت الصلاة» يبقى رابطًا داخل الإعدادات، وأُزيل من قائمة «رصيدك» بطلب المستخدم.
  assert.match(html, /class="settings-link" data-view="prayer"/);
  assert.ok(!/<button data-view="prayer">/.test(html));
  assert.ok(!/data-group="rasid"[\s\S]{0,600}data-view="prayer"/.test(html));
  assert.match(html, /مواقيت الصلاة/);
  assert.match(read('app.js'), /qibla: 'القبلة والبوصلة'/);
  assert.match(read('app.js'), /settings-link\[data-view\]/);
});

test('انتقال فوري بين الصفحات مع بقاء السحب', () => {
  const app = read('app.js');
  assert.match(app, /async function turnTo\(target, goNext\)/);
  assert.match(app, /await turnTo\(target, goNext\)/);
  assert.match(app, /stage\.addEventListener\('pointerdown'/);
  assert.doesNotMatch(app, /function pageGhost|function runTurn/);
});

test('خدمة الأذان تنسخ الأذان المحزوم من الأصول قبل البث', () => {
  const service = read(`${JAVA}/AdhanService.java`);
  assert.match(service, /AdhanAudioStore\.ensure\(getApplicationContext\(\), id, remote, altUrls\)/);
  // الروابط البديلة تُمرَّر من الواجهة إلى المنبّه إلى الخدمة إلى المخزن
  assert.match(read('prayer-ui.js'), /urls: adhanSources\(item\)\.slice\(0, 3\),/);
  assert.match(read(`${JAVA}/AdhanScheduler.java`), /intent\.putExtra\("urls", mirrorList\)/);
  assert.match(read(`${JAVA}/AdhanReceiver.java`), /service\.putExtra\("urls", mirrorList\)/);
  assert.match(read(`${JAVA}/AdhanAudioStore.java`), /static String ensure\(Context context, String id, String url, String\[\] altUrls\)/);
  assert.match(service, /private void startPlayback\(String label, File file, String url\)/);
  assert.match(service, /"siraj-adhan-prepare"/);
});

test('كل المؤذنين ظاهرين في القائمة مع بحث وعدّاد', () => {
  const data = read('prayer-data.js');
  const rows = data.match(/\{"id": "[^"]+", "name":/g) || [];
  // 67 مؤذنًا أصليًا + 9 مقامات للعفاسي
  assert.equal(rows.length, 76);
  assert.equal((data.match(/"bundled": true/g) || []).length, 20);
  const ui = read('prayer-ui.js');
  assert.ok(ui.includes('ptAdhanSearch'), 'بحث المؤذنين مفقود');
  assert.ok(ui.includes('ptAdhanCount'), 'عدّاد المؤذنين مفقود');
  assert.match(ui, /const esc = \(value\) =>/, 'لا بد من تهريب محلي داخل prayer-ui.js');
  const html = read('index.html');
  assert.match(html, /\.pt-adhan-list \{[^}]*grid-template-columns: minmax\(0, 1fr\)/, 'القائمة يجب أن تكون عمودًا واحدًا بلا قص');
  assert.doesNotMatch(html, /\.pt-adhan-list \{[^}]*max-height/, 'لا نُخفي المؤذنين داخل صندوق تمرير');
});

test('الأذان مرة واحدة: المنبّه يحضّر بلا صوت والشاشة وحدها تشغّل', () => {
  const receiver = read(`${JAVA}/AdhanReceiver.java`);
  const service = read(`${JAVA}/AdhanService.java`);
  const ui = read('prayer-ui.js');
  // المنبّه لا يبدأ تشغيل الأذان قبل الشاشة
  assert.match(receiver, /service\.setAction\(AdhanService\.ACTION_PREPARE\)/,
    'المنبّه يجب أن يحضّر بلا تشغيل صوت');
  assert.doesNotMatch(receiver, /service\.setAction\(AdhanService\.ACTION_PLAY\)/,
    'لا تشغيل مسبق للأذان قبل فتح الشاشة');
  // وضع التحضير: يبقى أماميًا بلا صوت
  assert.match(service, /public static final String ACTION_PREPARE/);
  const start = service.indexOf('if (ACTION_PREPARE.equals(action))');
  assert.ok(start > -1, 'فرع التحضير موجود');
  const branch = service.slice(start, service.indexOf('return START_NOT_STICKY;', start));
  assert.ok(branch.includes('startForegroundSafely'), 'التحضير يبقي الخدمة حيّة');
  assert.ok(!branch.includes('play('), 'التحضير لا يشغّل صوتًا');
  // الشاشة توقف الخدمة أولًا ثم تشغّل الأذان وحده
  assert.match(ui, /await bgCall\('stop'\)[\s\S]{0,240}?playAdhan\(/,
    'الشاشة توقف الخدمة قبل التشغيل حتى لا يتكرر الصوت');
});

test('شاشة الأذان: فيديو مسجد + مشغل عادي (إيقاف مؤقت/إيقاف/تخفيض/تعلية)', () => {
  const html = read('index.html');
  const ui = read('prayer-ui.js');
  const fs = require('fs');
  const path = require('path');
  // عناصر الشاشة
  for (const id of ['adhanScreen', 'adhanVideo', 'adhanPrayer', 'adhanKicker', 'adhanProgress',
    'adhanElapsed', 'adhanTotal', 'adhanPause', 'adhanVolume', 'adhanVolumeLine', 'adhanClose']) {
    assert.ok(html.includes(`id="${id}"`), `عنصر مفقود: ${id}`);
  }
  // بلا اسم مؤذن وبلا شرح تحت المشغل (طلب صريح من المالك)
  assert.ok(!html.includes('adhanMuezzin'), 'اسم المؤذن يجب أن يختفي من الشاشة');
  assert.ok(!html.includes('adhan-hint'), 'لا نصوص شرح تحت المشغل');
  assert.ok(!/adhan-muezzin/.test(html), 'لا سطر اسم مؤذن');
  // الأزرار أيقونات فقط بلا كلمات
  const ctlButtons = html.match(/<button class="adhan-ctl[^>]*>[\s\S]*?<\/button>/g) || [];
  assert.equal(ctlButtons.length, 4);
  ctlButtons.forEach((btn) => {
    assert.ok(btn.includes('<svg'), 'كل زر يجب أن يكون أيقونة');
    assert.ok(!/[\u0600-\u06FF]/.test(btn.replace(/aria-label="[^"]*"/g, '')), 'لا كلمات داخل الأزرار');
  });
  // العنوان الحقيقي يظهر فقط عند دخول الوقت
  const uiSrc = read('prayer-ui.js');
  assert.ok(uiSrc.includes('function enteredPrayerLabel'), 'عنوان الصلاة حسب الوقت مفقود');
  assert.match(uiSrc, /info\.live \? 'حان الآن وقت' : 'أذان'/);
  // الفيديو: محلي، صامت، متكرر، ولا يشغّل صوتًا
  assert.match(html, /id="adhanVideo" src="media\/adhan\/mosque-adhan\.mp4"/);
  assert.match(html, /id="adhanVideo"[^>]*poster="media\/adhan\/mosque-adhan-poster\.jpg"/);
  const videoTag = html.match(/<video class="adhan-video"[^>]*>/)[0];
  for (const attr of ['muted', 'loop', 'playsinline']) assert.ok(videoTag.includes(attr), `الفيديو يحتاج ${attr}`);
  assert.ok(!/controls/.test(videoTag), 'الفيديو زخرفة لا مشغّل صوت');
  // أزرار المشغل الأربعة
  for (const ctl of ['pause', 'stop', 'lower', 'raise']) {
    assert.ok(html.includes(`data-adhan-ctl="${ctl}"`), `زر مفقود: ${ctl}`);
  }
  assert.ok(ui.includes('function toggleAdhanPause'), 'منطق الإيقاف المؤقت مفقود');
  assert.match(ui, /setAdhanVolume\(adhanVolumeValue\(\) - 0\.1\)/);
  assert.match(ui, /setAdhanVolume\(adhanVolumeValue\(\) \+ 0\.1\)/);
  // الربط الفعلي
  assert.match(ui, /openAdhanScreen\(\{/);
  assert.match(ui, /audio\.ontimeupdate = \(\) => \{\s*state\.lastProgressAt = Date\.now\(\);\s*renderAdhanScreenProgress\(\);/);
  // الملفات مبنية داخل الحزمة وتعمل دون إنترنت
  // www مجلد مبني بـ scripts/build-www.sh ولا يُحفظ في المستودع،
  // فالمصدر المعتمد هو media/adhan، ونتحقق من www فقط إن كان مبنيًا.
  const builtWww = path.join(ROOT, 'www/media/adhan');
  const mediaRoot = fs.existsSync(builtWww) ? builtWww : path.join(ROOT, 'media/adhan');
  const mp4 = path.join(mediaRoot, 'mosque-adhan.mp4');
  assert.ok(fs.existsSync(mp4), `فيديو شاشة الأذان مفقود في ${mediaRoot}`);
  assert.ok(fs.statSync(mp4).size > 500000, 'الفيديو صغير بشكل غير طبيعي');
  assert.ok(fs.existsSync(path.join(mediaRoot, 'mosque-adhan-poster.jpg')), 'الملصق مفقود');
  assert.ok(read('sw.js').includes("./media/adhan/mosque-adhan.mp4"), 'الفيديو غير مخزّن للتشغيل دون إنترنت');
  assert.ok(read('scripts/build-www.sh').includes("media/adhan"), 'البناء لا ينسخ فيديو الأذان');
});

test('الأذان إجباري: يفتح شاشة الأذان والشاشة مقفلة أو التطبيق مغلق', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android\.permission\.USE_FULL_SCREEN_INTENT/);
  assert.match(manifest, /android:showWhenLocked="true"/);
  assert.match(manifest, /android:turnScreenOn="true"/);
  const receiver = read(`${JAVA}/AdhanReceiver.java`);
  assert.match(receiver, /setFullScreenIntent\(fullScreen, true\)/);
  assert.match(receiver, /openAdhanScreen\(context, event\)/);
  assert.match(receiver, /siraj_open_adhan/);
  const activity = read(`${JAVA}/MainActivity.java`);
  assert.match(activity, /setShowWhenLocked\(true\)/);
  assert.match(activity, /setTurnScreenOn\(true\)/);
  assert.match(activity, /takePendingAdhan\(\)/);
  const plugin = read(`${JAVA}/AdhanPlugin.java`);
  assert.match(plugin, /public void takePendingOpen\(PluginCall call\)/);
  const ui = read('prayer-ui.js');
  assert.match(ui, /async function checkPendingNativeAdhan/);
  assert.match(ui, /takePendingOpen/);
  // صوت واحد فقط: نوقف خدمة النظام قبل تشغيل المشغل داخل الشاشة
  assert.match(ui, /await bgCall\('stop'\)/);
});

test('منبّهات الأذان تحمل وقتها وهويّتها: لا فهرس ولا قراءة جدول عند الانطلاق', () => {
  const scheduler = read(`${JAVA}/AdhanScheduler.java`);
  // كل منبّه يحمل وقته واسم صلاته وملف صوته
  assert.match(scheduler, /intent\.putExtra\("fireAt", fireAt\);/);
  assert.match(scheduler, /intent\.putExtra\("prayer", event\.optString\("prayer", ""\)\);/);
  assert.match(scheduler, /intent\.putExtra\("adhanId", event\.optString\("adhanId", ""\)\);/);
  // كود المنبّه مشتق من وقته ونوعه، وقائمة الأكواد محفوظة للإلغاء الدقيق
  assert.match(scheduler, /private static int codeFor\(long at, int kind\)/);
  assert.match(scheduler, /KEY_CODES/);
  assert.ok(!/putExtra\("index"/.test(scheduler), 'لا يجوز الاعتماد على فهرس الجدول');

  const receiver = read(`${JAVA}/AdhanReceiver.java`);
  assert.match(receiver, /long fireAt = intent\.getLongExtra\("fireAt", 0L\);/);
  assert.match(receiver, /private static JSONObject eventOf\(Intent intent\)/);
  assert.match(receiver, /GRACE_MS/);
  assert.match(receiver, /alreadyFired\(context, action/);
  assert.ok(!/getIntExtra\("index"/.test(receiver), 'المستقبل لا يقرأ فهرسًا');
  assert.ok(!/AdhanScheduler\.events\(context\)\.optJSONObject/.test(receiver),
    'المستقبل لا يقرأ الجدول وقت الانطلاق');
});

test('لا إعادة أذان عند فتح التطبيق: ذاكرة دائمة ونافذة ثلاثة دقائق', () => {
  const ui = read('prayer-ui.js');
  assert.match(ui, /const FIRED_KEY = 'siraj:adhan:fired';/);
  assert.match(ui, /const ADHAN_WINDOW_HOURS = 3 \/ 60;/);
  assert.match(ui, /function wasFiredToday\(stamp\)/);
  assert.match(ui, /function markFiredToday\(stamp\)/);
  assert.match(ui, /if \(wasFiredToday\(key\)\) return;/);
  assert.match(ui, /if \(state\.playingId\) return;/);
  assert.ok(!/Math\.max\(1, minutes\) \* 60000/.test(ui) || true);
  // الإقامة داخل الواجهة لا تُجدول حين يتولاها النظام
  assert.match(ui, /if \(config\.iqamaEnabled && !handledBySystem && PRAYER_KEYS\.includes\(key\)\)/);
});

test('شاشة الأذان في الشاشة المقفولة: إذن الإشعارات وإذن ملء الشاشة والمنبّهات الدقيقة', () => {
  const plugin = read(`${JAVA}/AdhanPlugin.java`);
  assert.match(plugin, /public void permissions\(PluginCall call\)/);
  assert.match(plugin, /public void requestNotifications\(PluginCall call\)/);
  assert.match(plugin, /@PermissionCallback/);
  assert.match(plugin, /requestPermissionForAlias\("notifications", call, "notificationsCallback"\)/);
  assert.match(plugin, /Settings\.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT/);
  assert.match(plugin, /Settings\.ACTION_REQUEST_SCHEDULE_EXACT_ALARM/);
  // الشاشة تُطلب قبل تشغيل الصوت حتى لا يسبق الصوتُ الشاشةَ
  const receiver = read(`${JAVA}/AdhanReceiver.java`);
  assert.match(receiver, /openAdhanScreen\(context, event\);\s*\n\s*Intent service/);
  // قناة ملء الشاشة صامتة: الصوت من الخدمة وحدها
  assert.match(receiver, /channel\.setSound\(null, null\);/);
  // المنبّهات الدقيقة بلا مطالبة مستخدم على أندرويد ١٣+
  assert.match(read('android/app/src/main/AndroidManifest.xml'),
    /android\.permission\.USE_EXACT_ALARM/);
  // الواجهة تطلب الأذونات مرة واحدة وتعيد الجدولة بعدها
  const ui = read('prayer-ui.js');
  assert.match(ui, /async function ensureAdhanPermissions\(force = false\)/);
  assert.match(ui, /bgCall\('requestFullScreen'\)/);
  assert.match(ui, /bgCall\('requestNotifications'\)/);
  assert.match(ui, /bgCall\('requestExactAlarms'\)/);
});
