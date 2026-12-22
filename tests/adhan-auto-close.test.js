'use strict';

/*
 * الإغلاق بعد الأذان مضمون من الطبقة الأصلية:
 * - منبّه إغلاق مجدول (AlarmManager) لا يعتمد على مؤقتات الواجهة.
 * - إلغاء كل الإشعارات عند الإغلاق.
 * - منطق الواجهة يجدول الإغلاق عند بدء أذان الصلاة ويلغيه عند إيقاف المستخدم.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const JAVA = 'android/app/src/main/java/com/quran/mushaf';
const Sleep = require('../prayer-ui.js');

test('الإغلاق الأصلي: مؤقّت داخل العملية بمهلة الإعداد — بلا منبّهات ولا أذونات', () => {
  const closer = read(`${JAVA}/AdhanCloser.java`);
  assert.match(closer, /static void schedule\(Context context, int delayMs\)/);
  assert.match(closer, /HANDLER\.postDelayed\(pendingClose/);
  // لا اعتماد على AlarmManager ولا على مستلم بثّ خارجي
  assert.doesNotMatch(closer, /AlarmManager/);
  assert.doesNotMatch(closer, /PendingIntent/);
  assert.match(closer, /static void cancel\(\)/);
  assert.match(closer, /HANDLER\.removeCallbacks\(pendingClose\)/);
  assert.match(closer, /settings\.optBoolean\("closeAfterAdhan", true\)/);
  // الافتراضي صفر: إغلاق فور انتهاء الأذان
  assert.match(closer, /settings\.optInt\("closeDelaySeconds", 0\)/);
});

test('الإغلاق الأصلي: يلغي الإشعارات ويُنهي النشاط والعملية', () => {
  const closer = read(`${JAVA}/AdhanCloser.java`);
  assert.match(closer, /NotificationManagerCompat\.from\(context\)\.cancelAll\(\)/);
  assert.match(closer, /manager\.cancelAll\(\)/);
  assert.match(closer, /stopService\(new Intent\(context, AdhanService\.class\)\)/);
  assert.match(closer, /activity\.finishAndRemoveTask\(\)/);
  assert.match(closer, /Process\.killProcess\(Process\.myPid\(\)\)/);
});

test('الإغلاق الأصلي: مرجع للنشاط الحالي، ولا مستلم بثّ ولا إذن منبّهات في البيان', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(manifest, /AdhanCloseReceiver/);
  assert.doesNotMatch(manifest, /SCHEDULE_EXACT_ALARM[^\n]*Adhan/);
  const activity = read(`${JAVA}/MainActivity.java`);
  assert.match(activity, /static MainActivity current\(\)/);
  assert.match(activity, /currentActivity = this;/);
  assert.ok(!fs.existsSync(path.join(ROOT, `${JAVA}/AdhanCloseReceiver.java`)), 'مستلم البثّ لم يبق له دور');
});

test('الإغلاق الأصلي: انتهاء الأذان يجدول الإغلاق، وإيقاف المستخدم يلغيه', () => {
  const service = read(`${JAVA}/AdhanService.java`);
  const completion = service.slice(service.indexOf('public void onCompletion'), service.indexOf('public boolean onError'));
  assert.match(completion, /stopEverything\(\);/);
  assert.match(completion, /scheduleCloseAfterAdhan\(\);/);
  const timeoutBlock = service.slice(service.indexOf('private final Runnable timeout'), service.indexOf('public void onCreate'));
  assert.match(timeoutBlock, /scheduleCloseAfterAdhan\(\)/);
  assert.match(service, /if \(ACTION_STOP\.equals\(action\)\) \{\s*\n\s*\/\/[^\n]*\n\s*AdhanCloser\.cancel\(this\);/);
  assert.match(service, /AdhanCloser\.cancel\(this\);\s*\n\s*startForegroundSafely\(buildNotification\(title, "الأذان يعمل الآن"\)\);/);
});

test('الواجهة: جدولة إغلاق أصلية عند بدء أذان الصلاة + سياسة الإغلاق في إعدادات الخلفية', () => {
  const ui = read('prayer-ui.js');
  assert.match(ui, /closeAfterAdhan: config\.closeAfterAdhan !== false,/);
  assert.match(ui, /closeDelaySeconds: Math\.max\(0, Math\.min\(600, num\(config\.closeDelaySeconds, 0\)\)\),/);
  assert.match(ui, /if \(state\.adhanLive && hasScreenGuard\(\) && state\.config\.closeAfterAdhan !== false\) \{/);
  // انتهاء الأذان + (المهلة = صفر افتراضيًا) + هامش أمان ثانيتين
  assert.match(ui, /const totalMs = Math\.round\(\(state\.playingSeconds \+ Math\.max\(0, num\(state\.config\.closeDelaySeconds, 0\)\) \+ 2\) \* 1000\);/);
  assert.match(ui, /screenCall\('scheduleClose', \{ delayMs: totalMs, kill: true \}\);/);
  // الإيقاف اليدوي يلغي الموعد الأصلي
  assert.match(ui, /if \(hasScreenGuard\(\)\) screenCall\('cancelClose', \{\}\);/);
});

test('الواجهة: لا جدولة إغلاق لأذان المعاينة ولا حين يكون الإعداد متوقفًا', () => {
  const ui = read('prayer-ui.js');
  const block = ui.slice(ui.indexOf('if (state.adhanLive && hasScreenGuard()'), ui.indexOf('if (state.adhanLive && hasScreenGuard()') + 400);
  assert.match(block, /state\.adhanLive/);
  assert.match(block, /closeAfterAdhan !== false/);
  assert.doesNotMatch(block, /adhanLive \|\|/);
});

test('الإغلاق الافتراضي: فور انتهاء الأذان بلا مهلة، مع ترقية إعدادات المستخدمين القدامى', () => {
  const ui = read('prayer-ui.js');
  // الافتراضي في العقدة والقرار
  assert.match(ui, /closeDelaySeconds: 0,/);
  assert.match(ui, /delayMs: Math\.max\(0, num\(config\.closeDelaySeconds, 0\)\) \* 1000,/);
  // ترقية لمرة واحدة: المهلة المحفوظة من إصدارات سابقة تصبح صفرًا
  assert.match(ui, /const delayMigrated = !!\(savedConfig && Number\(savedConfig\.closeDelayVersion\) >= 2\);/);
  assert.match(ui, /if \(!delayMigrated\) \{\s*\n\s*config\.closeDelaySeconds = 0;\s*\n\s*config\.closeDelayVersion = 2;/);
  assert.match(ui, /try \{ localStorage\.setItem\(KEY, JSON\.stringify\(config\)\); \}/);
  // صفر مهلة يعني إغلاقًا فور تسجيل انتهاء الأذان
  const immediate = Sleep.decideClose(
    { closeEligible: true, adhanEndedAt: 1000, lastInteraction: 1000 }, 1000,
    Sleep.closeConfig({ enabled: true, delayMs: 0 }));
  assert.equal(immediate.action, 'close');
  assert.equal(immediate.reason, 'after-adhan');
});
