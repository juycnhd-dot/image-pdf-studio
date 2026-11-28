'use strict';

/* ===== Settings you can change ===== */
const REQUIRED_ADS = 3;            // ads needed to unlock Pro (try 3 to 10)
const PRO_DURATION_HOURS = 3;      // how long Pro stays active
const FREE_BATCH_LIMIT = 9;        // free users: up to 9 files at once
const FREE_PDF_MERGE_LIMIT = 3;    // free users: merge up to 3 PDFs
const USE_TEST_ADS = true;         // set false only after you add your own AdMob IDs
const REWARDED_AD_ID = 'ca-app-pub-3940256099942544/5224354917'; // Google test ID
const BANNER_AD_ID = 'ca-app-pub-3940256099942544/6300978111';   // Google test ID
/* ==================================== */

const KEY_ADS = 'ips_ads';
const KEY_PRO = 'ips_pro_until';
const KEY_HIST = 'ips_history';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');

function store(key, def) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? def : JSON.parse(v);
  } catch (e) { return def; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

const plugins = () => (window.Capacitor && window.Capacitor.Plugins) || {};
const isNative = () => !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());

function fmt(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1024 / 1024).toFixed(2) + ' MB';
}
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ===== Pro system ===== */
function isPro() { return Date.now() < Number(store(KEY_PRO, 0)); }
function proLeftText() {
  const ms = Number(store(KEY_PRO, 0)) - Date.now();
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return pad(h) + 'h ' + pad(m) + 'm left';
}

function updateModalUI() {
  const c = Number(store(KEY_ADS, 0));
  $('reqAds').textContent = REQUIRED_ADS;
  $('proHours').textContent = PRO_DURATION_HOURS;
  $('adCount').textContent = c + ' / ' + REQUIRED_ADS;
  $('adBar').style.width = Math.min(100, (c / REQUIRED_ADS) * 100) + '%';
  $('watchBtn').textContent = 'Watch Ad (' + Math.min(c + 1, REQUIRED_ADS) + '/' + REQUIRED_ADS + ')';
}
function openProModal() {
  if (isPro()) { toast('Pro Active: ' + proLeftText()); return; }
  updateModalUI();
  $('proModal').classList.add('show');
}
function closeProModal() { $('proModal').classList.remove('show'); }

let lastProState = null;
function refreshAll() {
  const pro = isPro();
  $('proBtn').hidden = pro;
  $('proBadge').hidden = !pro;
  if (pro) $('proBadge').textContent = 'Pro Active: ' + proLeftText();
  $('settingsPro').textContent = pro ? 'Active (' + proLeftText() + ')' : 'Not active';
  if (lastProState !== pro) {
    lastProState = pro;
    syncBanner();
  }
}

function registerReward() {
  let c = Number(store(KEY_ADS, 0)) + 1;
  if (c >= REQUIRED_ADS) {
    c = 0;
    save(KEY_PRO, Date.now() + PRO_DURATION_HOURS * 3600000);
    save(KEY_ADS, 0);
    closeProModal();
    toast('Pro unlocked for ' + PRO_DURATION_HOURS + ' hours');
  } else {
    save(KEY_ADS, c);
  }
  updateModalUI();
  refreshAll();
}

/* ===== AdMob ===== */
let adsReady = false;
let bannerShown = false;
let adBusy = false;

async function initAds() {
  const AdMob = plugins().AdMob;
  if (!AdMob || !isNative()) return;
  try {
    await AdMob.initialize({ initializeForTesting: USE_TEST_ADS });
    await AdMob.addListener('onRewardedVideoAdReward', () => registerReward());
    adsReady = true;
    syncBanner();
  } catch (e) { adsReady = false; }
}

async function syncBanner() {
  const AdMob = plugins().AdMob;
  if (!AdMob || !adsReady) return;
  const want = !isPro();
  if (want === bannerShown) return;
  try {
    if (want) {
      await AdMob.showBanner({
        adId: BANNER_AD_ID,
        adSize: 'ADAPTIVE_BANNER',
        position: 'BOTTOM_CENTER',
        margin: 56,
        isTesting: USE_TEST_ADS
      });
    } else {
      await AdMob.removeBanner();
    }
    bannerShown = want;
  } catch (e) {}
}

async function watchAd() {
  if (adBusy) return;
  adBusy = true;
  const btn = $('watchBtn');
  btn.textContent = 'Loading ad...';
  try {
    const AdMob = plugins().AdMob;
    if (AdMob && adsReady) {
      await AdMob.prepareRewardVideoAd({ adId: REWARDED_AD_ID, isTesting: USE_TEST_ADS });
      await AdMob.showRewardVideoAd();
    } else if (!isNative()) {
      await sleep(2000);   // browser preview only: simulated ad
      registerReward();
    } else {
      toast('Ads are not ready. Check your internet and try again.');
    }
  } catch (e) {
    toast('No ad available right now. Try again in a moment.');
  }
  adBusy = false;
  updateModalUI();
}

/* ===== Navigation ===== */
function showView(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $('view-' + name).classList.add('active');
  const navName = name === 'tool' ? 'home' : name;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === navName));
  if (name === 'history') renderHistory();
  window.scrollTo(0, 0);
}

/* ===== Tools ===== */
const TOOLS = {
  compress:    { title: 'Compress image', accept: 'image/*', opts: ['quality'], btn: 'Compress' },
  convert:     { title: 'Convert image', accept: 'image/*', opts: ['format'], btn: 'Convert' },
  resize:      { title: 'Resize image', accept: 'image/*', opts: ['resize'], btn: 'Resize' },
  img2pdf:     { title: 'Images to PDF', accept: 'image/*', opts: [], btn: 'Create PDF' },
  pdfmerge:    { title: 'Merge PDF', accept: 'application/pdf', opts: [], btn: 'Merge', min: 2 },
  pdfcompress: { title: 'Optimize PDF', accept: 'application/pdf', opts: [], btn: 'Optimize' }
};
let current = null;
let files = [];
let lastOutputs = [];

function openTool(key) {
  current = key;
  const t = TOOLS[key];
  files = [];
  lastOutputs = [];
  $('toolTitle').textContent = t.title;
  $('fileInput').accept = t.accept;
  $('fileInput').value = '';
  $('dropText').textContent = t.accept === 'application/pdf' ? 'Select PDF files' : 'Select photos';
  $('fileInfo').textContent = '';
  $('opt-quality').hidden = !t.opts.includes('quality');
  $('opt-format').hidden = !t.opts.includes('format');
  $('opt-resize').hidden = !t.opts.includes('resize');
  $('ultra').checked = false;
  $('result').hidden = true;
  $('runBtn').textContent = t.btn;
  $('runBtn').disabled = false;
  showView('tool');
}

function totalSize(list) { return list.reduce((s, f) => s + f.size, 0); }

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Cannot read ' + file.name)); };
    img.src = url;
  });
}
function drawToBlob(img, w, h, type, q) {
  return new Promise((resolve, reject) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), type, q);
  });
}
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const baseName = (n) => n.replace(/\.[^.]+$/, '');

async function compressImage(file, q, ultra) {
  const type = file.type === 'image/png' || file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const quality = ultra ? 0.95 : q / 100;
  const maxDim = ultra ? 0 : 2048;
  let blob = null;
  try {
    if (typeof imageCompression === 'function') {
      blob = await imageCompression(file, {
        maxSizeMB: 100,
        initialQuality: quality,
        fileType: type,
        useWebWorker: false,
        maxWidthOrHeight: maxDim || undefined,
        alwaysKeepResolution: !!ultra
      });
    }
  } catch (e) { blob = null; }
  if (!blob) {
    const img = await loadImage(file);
    let w = img.naturalWidth, h = img.naturalHeight;
    if (maxDim && Math.max(w, h) > maxDim) {
      const s = maxDim / Math.max(w, h);
      w = Math.round(w * s); h = Math.round(h * s);
    }
    blob = await drawToBlob(img, w, h, type, quality);
  }
  return { blob, type: blob.type || type };
}

async function runCompress() {
  const q = Number($('quality').value);
  const ultra = $('ultra').checked;
  const outs = [];
  for (const f of files) {
    const r = await compressImage(f, q, ultra);
    outs.push({ name: baseName(f.name) + '_compressed.' + (EXT[r.type] || 'jpg'), blob: r.blob });
  }
  return outs;
}

async function runConvert() {
  const type = $('format').value;
  const outs = [];
  for (const f of files) {
    const img = await loadImage(f);
    const blob = await drawToBlob(img, img.naturalWidth, img.naturalHeight, type, 0.92);
    outs.push({ name: baseName(f.name) + '.' + EXT[type], blob });
  }
  return outs;
}

async function runResize() {
  const wIn = parseInt($('width').value, 10) || 0;
  const hIn = parseInt($('height').value, 10) || 0;
  if (!wIn && !hIn) throw new Error('Enter a width or a height');
  const outs = [];
  for (const f of files) {
    const img = await loadImage(f);
    const ow = img.naturalWidth, oh = img.naturalHeight;
    let w = wIn, h = hIn;
    if (w && !h) h = Math.round((oh * w) / ow);
    else if (h && !w) w = Math.round((ow * h) / oh);
    w = Math.min(Math.max(w, 1), 8000);
    h = Math.min(Math.max(h, 1), 8000);
    const type = EXT[f.type] ? f.type : 'image/jpeg';
    const blob = await drawToBlob(img, w, h, type, 0.92);
    outs.push({ name: baseName(f.name) + '_' + w + 'x' + h + '.' + EXT[type], blob });
  }
  return outs;
}

async function runImg2Pdf() {
  const { PDFDocument } = PDFLib;
  const pdf = await PDFDocument.create();
  const PW = 595, PH = 842, M = 20;
  for (const f of files) {
    const img = await loadImage(f);
    let w = img.naturalWidth, h = img.naturalHeight;
    if (Math.max(w, h) > 2000) {
      const s = 2000 / Math.max(w, h);
      w = Math.round(w * s); h = Math.round(h * s);
    }
    const jpg = await drawToBlob(img, w, h, 'image/jpeg', 0.9);
    const emb = await pdf.embedJpg(await jpg.arrayBuffer());
    const scale = Math.min((PW - 2 * M) / w, (PH - 2 * M) / h);
    const dw = w * scale, dh = h * scale;
    const page = pdf.addPage([PW, PH]);
    page.drawImage(emb, { x: (PW - dw) / 2, y: (PH - dh) / 2, width: dw, height: dh });
  }
  const bytes = await pdf.save();
  return [{ name: 'Images.pdf', blob: new Blob([bytes], { type: 'application/pdf' }) }];
}

async function runPdfMerge() {
  const { PDFDocument } = PDFLib;
  const out = await PDFDocument.create();
  for (const f of files) {
    const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  const bytes = await out.save();
  return [{ name: 'Merged.pdf', blob: new Blob([bytes], { type: 'application/pdf' }) }];
}

async function runPdfOptimize() {
  const { PDFDocument } = PDFLib;
  const outs = [];
  for (const f of files) {
    const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
    const bytes = await src.save({ useObjectStreams: true });
    outs.push({ name: baseName(f.name) + '_optimized.pdf', blob: new Blob([bytes], { type: 'application/pdf' }) });
  }
  return outs;
}

const RUNNERS = {
  compress: runCompress, convert: runConvert, resize: runResize,
  img2pdf: runImg2Pdf, pdfmerge: runPdfMerge, pdfcompress: runPdfOptimize
};

async function run() {
  const t = TOOLS[current];
  if (!files.length) { toast('Select files first'); return; }
  if (t.min && files.length < t.min) { toast('Select at least ' + t.min + ' files'); return; }
  if (files.length > FREE_BATCH_LIMIT && !isPro()) {
    toast('Batch of 10+ files is a Pro feature');
    openProModal();
    return;
  }
  if (current === 'pdfmerge' && files.length > FREE_PDF_MERGE_LIMIT && !isPro()) {
    toast('Merging more than ' + FREE_PDF_MERGE_LIMIT + ' PDFs is a Pro feature');
    openProModal();
    return;
  }
  const btn = $('runBtn');
  btn.disabled = true;
  btn.textContent = 'Working...';
  $('result').hidden = true;
  try {
    const outs = await RUNNERS[current]();
    const before = totalSize(files);
    const after = outs.reduce((s, o) => s + o.blob.size, 0);
    lastOutputs = outs;
    let line = 'Done: ' + outs.length + ' file(s)\nBefore: ' + fmt(before) + '  After: ' + fmt(after);
    if (after < before) line += '\nSaved ' + Math.round((1 - after / before) * 100) + '%';
    else if (current === 'compress' || current === 'pdfcompress') line += '\nThis file could not be made smaller.';
    $('resultText').style.whiteSpace = 'pre-line';
    $('resultText').textContent = line;
    $('result').hidden = false;
    addHistory({ tool: t.title, count: outs.length, before, after, time: Date.now() });
  } catch (e) {
    toast(e && e.message ? e.message : 'Something went wrong');
  }
  btn.disabled = false;
  btn.textContent = t.btn;
}

/* ===== Save / share ===== */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('Read failed'));
    r.readAsDataURL(blob);
  });
}
const safeName = (n) => n.replace(/[^\w.\- ]/g, '_');

async function saveOutputs() {
  if (!lastOutputs.length) return;
  const P = plugins();
  try {
    if (isNative() && P.Filesystem && P.Share) {
      const uris = [];
      for (const o of lastOutputs) {
        const data = await blobToBase64(o.blob);
        const r = await P.Filesystem.writeFile({ path: safeName(o.name), data, directory: 'CACHE' });
        uris.push(r.uri);
      }
      await P.Share.share({ title: 'Image PDF Studio', files: uris, dialogTitle: 'Save or share' });
    } else {
      for (const o of lastOutputs) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(o.blob);
        a.download = o.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        await sleep(300);
      }
    }
  } catch (e) {
    toast('Could not save. Try again.');
  }
}

/* ===== History ===== */
function addHistory(entry) {
  const list = store(KEY_HIST, []);
  list.unshift(entry);
  save(KEY_HIST, list.slice(0, 50));
}
function renderHistory() {
  const box = $('historyList');
  box.textContent = '';
  const list = store(KEY_HIST, []);
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = 'Nothing here yet. Your finished jobs will show up here.';
    box.appendChild(p);
    return;
  }
  list.forEach((h) => {
    const d = document.createElement('div');
    d.className = 'hist';
    d.textContent = h.tool + ' (' + h.count + ' file' + (h.count > 1 ? 's' : '') + ')';
    const s = document.createElement('small');
    s.textContent = fmt(h.before) + ' to ' + fmt(h.after) + '  |  ' + new Date(h.time).toLocaleString();
    d.appendChild(s);
    box.appendChild(d);
  });
}

/* ===== Events ===== */
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => openTool(b.dataset.tool)));
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$('backBtn').addEventListener('click', () => showView('home'));
$('runBtn').addEventListener('click', run);
$('saveBtn').addEventListener('click', saveOutputs);
$('proBtn').addEventListener('click', openProModal);
$('promoBtn').addEventListener('click', openProModal);
$('proBadge').addEventListener('click', () => toast('Pro Active: ' + proLeftText()));
$('watchBtn').addEventListener('click', watchAd);
$('closeProModal').addEventListener('click', closeProModal);
$('clearHistory').addEventListener('click', () => { save(KEY_HIST, []); renderHistory(); });
$('quality').addEventListener('input', () => { $('qualityVal').textContent = $('quality').value + '%'; });
$('ultra').addEventListener('change', () => {
  if ($('ultra').checked && !isPro()) {
    $('ultra').checked = false;
    toast('Ultra-HD lossless is a Pro feature');
    openProModal();
  }
});
$('fileInput').addEventListener('change', () => {
  files = Array.from($('fileInput').files || []);
  $('result').hidden = true;
  $('fileInfo').textContent = files.length
    ? files.length + ' file(s) selected, total ' + fmt(totalSize(files))
    : '';
  if (files.length > FREE_BATCH_LIMIT && !isPro()) {
    toast('10+ files needs Pro. Select 9 or fewer, or unlock Pro.');
  }
});

/* ===== Start ===== */
updateModalUI();
initAds();
setInterval(refreshAll, 1000);
refreshAll();
