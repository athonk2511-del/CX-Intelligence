/* Language switch for the dashboard (2026-12-17): English / Bahasa Indonesia.
   The screens are written in English with some Indonesian. Rather than rewrite every screen, this module watches the page
   and swaps known text on screen (labels, buttons, column titles, statuses, menu names, placeholders and tooltips) for the
   chosen language. Text it does not know (names, numbers, long notes, data from GX One) stays as it is.
   Add a pair to PAIRS to translate more: [English, Indonesian]. Exact text matches first; phrases of two words or more
   are also replaced inside longer text. */

const PAIRS = [
  // header, menu, common
  ['Re-sync data', 'Sinkron ulang data'], ['Log out', 'Keluar'], ['Dark', 'Gelap'], ['Light', 'Terang'],
  ['Switch to light mode', 'Ganti ke mode terang'], ['Switch to dark mode', 'Ganti ke mode gelap'],
  ['Notifikasi update sistem', 'Notifikasi update sistem'], ['Reload sekarang', 'Reload sekarang'],
  ['Executive overview', 'Ringkasan eksekutif'], ['Trouble tickets', 'Tiket gangguan'], ['Chat omnichannel', 'Chat omnichannel'],
  ['Growth & churn', 'Pertumbuhan & churn'], ['Intracity churn', 'Churn Intracity'], ['Churn risk', 'Risiko churn'],
  ['Customer map', 'Peta pelanggan'], ['Surveys', 'Survei'], ['Role management', 'Manajemen peran'], ['Tracking setup', 'Pengaturan tracking'],
  ['WWR · arrivals board', 'WWR · papan kedatangan'], ['WCM · arrivals board', 'WCM · papan kedatangan'], ['Arrivals board', 'Papan kedatangan'],
  ['Customer satisfaction', 'Kepuasan pelanggan'], ['Executive summary', 'Ringkasan eksekutif'], ['Customer locations', 'Lokasi pelanggan'],
  ['Churn risk forecast', 'Prakiraan risiko churn'], ['Growth and churn by city', 'Pertumbuhan dan churn per kota'],
  ['Trouble tickets, escalation and resolution', 'Tiket gangguan, eskalasi dan penyelesaian'], ['Response time and impact analysis', 'Waktu respons dan analisa dampak'],
  ['No access', 'Tidak ada akses'], ['Loading', 'Memuat'], ['loading', 'memuat'], ['error', 'error'],
  ['Save', 'Simpan'], ['Cancel', 'Batal'], ['Close', 'Tutup'], ['Edit', 'Ubah'], ['Remove', 'Hapus'], ['Restore', 'Pulihkan'], ['Show', 'Tampilkan'], ['Hide', 'Sembunyikan'],
  ['Discard', 'Buang'], ['Show all', 'Tampilkan semua'], ['All', 'Semua'], ['Status', 'Status'], ['Sort', 'Urutkan'], ['Search', 'Cari'],
  // role management
  ['Users', 'Pengguna'], ['Dispatchers', 'Dispatcher'], ['Viewers', 'Viewer'], ['Admins', 'Admin'], ['Add user', 'Tambah pengguna'], ['+ Add user', '+ Tambah pengguna'],
  ['Disable', 'Nonaktifkan'], ['Enable', 'Aktifkan'], ['New backup key', 'Backup key baru'], ['Create user', 'Buat pengguna'], ['Save changes', 'Simpan perubahan'],
  ['Role', 'Peran'], ['Menus', 'Menu'], ['User', 'Pengguna'], ['Last change', 'Perubahan terakhir'], ['ACTIVE', 'AKTIF'], ['DISABLED', 'NONAKTIF'],
  // IDS layout and controls
  ['Board', 'Board'], ['Map', 'Peta'], ['Side by side', 'Berdampingan'], ['Branch', 'Cabang'], ['Plan', 'Plan'],
  ['Tidy all routes', 'Rapikan semua route'], ['Teams & crew ▾', 'Team & kru ▾'], ['Hide teams & crew ▴', 'Tutup team & kru ▴'], ['Settings ▾', 'Pengaturan ▾'], ['Hide settings ▴', 'Tutup pengaturan ▴'],
  ['Info & legenda ▾', 'Info & legenda ▾'], ['Sembunyikan info ▴', 'Sembunyikan info ▴'], ['set by the branch filter above', 'mengikuti filter cabang di atas'],
  ['Unsaved settings changes', 'Ada perubahan pengaturan yang belum disimpan'], ['Unsaved changes', 'Ada perubahan yang belum disimpan'], ['No unsaved changes.', 'Tidak ada perubahan yang belum disimpan.'],
  ['Shared', 'Bersama'], ['Technicians', 'Teknisi'], ['Road', 'Jalan'], ['Rebalance', 'Rebalance'], ['Rebalance now', 'Rebalance sekarang'], ['Keep current plan', 'Pertahankan plan sekarang'],
  ['Card colour', 'Warna kartu'], ['WO per cell', 'WO per grid'], ['View only', 'Hanya lihat'], ['View only · team names', 'Hanya lihat · nama team'],
  ['Open WWR jobs', 'Job WWR open'], ['Open WCM jobs', 'Job WCM open'], ['Grid cells with work', 'Grid berisi pekerjaan'], ['Teams needed', 'Team dibutuhkan'],
  ['Near SLA breach', 'Mendekati batas SLA'], ['Scheduled today', 'Terjadwal hari ini'], ['Deferred to H+1', 'Ditunda ke H+1'], ['Drive times', 'Waktu tempuh'],
  ['Done today', 'Selesai hari ini'], ['On site now', 'Sedang di lokasi'], ['Waiting', 'Menunggu'], ['Technician arrivals', 'Kedatangan teknisi'],
  ['Hari ini', 'Hari ini'], ['Besok', 'Besok'], ['Tanggal', 'Tanggal'], ['Bulan', 'Bulan'], ['Tahun', 'Tahun'], ['Semua', 'Semua'],
  ['Plan hari ini', 'Plan hari ini'], ['History (tidak bisa diubah)', 'History (tidak bisa diubah)'], ['Rekap bulan', 'Rekap bulan'],
  // board
  ['Dispatch board', 'Dispatch board'], ['Work order', 'Work order'], ['Customer', 'Pelanggan'], ['Job', 'Pekerjaan'], ['Priority', 'Prioritas'], ['Drive', 'Perjalanan'],
  ['Customer status', 'Status pelanggan'], ['Technician', 'Teknisi'], ['Locate', 'Lokasi'], ['Locate team', 'Lokasi team'], ['+ Note', '+ Catatan'],
  ['Break', 'Istirahat'], ['Problem', 'Kendala'], ['Mass outage', 'Gangguan massal'], ['Problem solved', 'Kendala selesai'], ['Start break', 'Mulai istirahat'],
  ['End mass outage', 'Akhiri gangguan massal'], ['Cancel mass outage', 'Batalkan gangguan massal'], ['End now', 'Akhiri sekarang'],
  ['Not contacted', 'Belum dihubungi'], ['Confirmed', 'Terkonfirmasi'], ['No answer', 'Tidak menjawab'], ['Asks to reschedule', 'Minta reschedule'], ['Cancelled', 'Dibatalkan'],
  ['Not started', 'Belum mulai'], ['On the way', 'Dalam perjalanan'], ['Checked in', 'Check-in'], ['Checked out', 'Check-out'], ['On site', 'Di lokasi'],
  ['Act now', 'Tangani sekarang'], ['Due soon', 'Segera jatuh tempo'], ['Due today', 'Jatuh tempo hari ini'], ['Due tomorrow', 'Jatuh tempo besok'], ['Safe · negotiable', 'Aman · bisa dinegosiasi'], ['Done', 'Selesai'],
  ['Move to…', 'Pindahkan ke…'], ['Move to', 'Pindahkan ke'], ['Defer to H+1', 'Tunda ke H+1'], ['Defer H+1', 'Tunda H+1'], ['Show on board', 'Tampilkan di board'], ['Show on the map', 'Tampilkan di peta'],
  ['No location', 'Tanpa lokasi'], ['No tracker', 'Tanpa tracker'], ['Teams on the map', 'Team di peta'], ['live technicians', 'teknisi live'],
  ['Find a customer: CID, user ID, WO, name…', 'Cari pelanggan: CID, user ID, WO, nama…'], ['Dispatcher change log', 'Log perubahan dispatcher'],
  ['Still working', 'Masih dikerjakan'], ['Full screen for a TV', 'Layar penuh untuk TV'], ['TV mode', 'Mode TV'], ['Exit TV mode', 'Keluar mode TV'],
  ['Pause page turning', 'Hentikan pergantian halaman'], ['Next page every', 'Halaman berikutnya setiap'],
  // settings
  ['Teams & crew', 'Team & kru'], ['Settings', 'Pengaturan'], ['Save planning setup', 'Simpan setup planning'], ['Save team details', 'Simpan detail team'], ['Reset defaults', 'Kembalikan default'],
  ['Discard all unsaved changes', 'Buang semua perubahan yang belum disimpan'], ['Available', 'Tersedia'], ['Teams', 'Team'], ['Hub', 'Hub'], ['Access', 'Akses'], ['Scope', 'Cakupan'],
  ['Include In Progress orders', 'Ikutkan WO In Progress'], ['Road drive times (OSRM)', 'Waktu tempuh jalan (OSRM)'], ['+ Add hub', '+ Tambah hub'], ['+ Add job type', '+ Tambah jenis pekerjaan'],
  ['Dispatchers may change the planning setup (number of teams, hub, shift)', 'Dispatcher boleh mengubah setup planning (jumlah team, hub, shift)'],
  // Indonesian labels shown in English mode
  ['Arrival punctuality today', 'Ketepatan kedatangan hari ini'], ['Arrival punctuality', 'Ketepatan kedatangan'], ['On time', 'Tepat waktu'], ['Early', 'Lebih cepat'],
  ['Not arrived, past ETA', 'Belum tiba, lewat ETA'], ['Not visited', 'Tidak didatangi'], ['Report & delay reasons', 'Laporan & alasan delay'], ['Close report', 'Tutup laporan'],
  ['Summary', 'Ringkasan'], ['Per team', 'Per team'], ['Late work orders', 'WO yang terlambat'], ['Reason', 'Alasan'], ['Rated', 'Dinilai'], ['Result', 'Hasil'], ['Locked at', 'Dikunci saat'],
  ['Note (optional)', 'Catatan (opsional)'], ['No late work order yet.', 'Belum ada WO yang terlambat.'], ['Created in GX One', 'Dibuat di GX One'],
  ['Previous WO took longer than planned', 'WO sebelumnya lebih lama dari perkiraan'], ['Drive took longer than planned', 'Perjalanan lebih lama dari perkiraan'],
  ['Left the hub late', 'Berangkat terlambat dari hub'], ['Handling a mass outage', 'Menangani gangguan massal (gamas)'], ['Waiting for / requested by the customer', 'Menunggu / permintaan pelanggan'],
  ['Location hard to find', 'Lokasi sulit ditemukan'], ['Vehicle or equipment problem', 'Kendaraan atau peralatan bermasalah'], ['Technician stopped / not moving', 'Teknisi berhenti / tidak bergerak'], ['Other', 'Lainnya'],
  ['Technician alarm', 'Alarm teknisi'], ['View history', 'Lihat riwayat'], ['Type the agent name', 'Ketik nama agent'], ['Name of the agent who called', 'Nama agent yang menghubungi'],
  ['Held work orders', 'WO tertahan'], ['Add to IDS', 'Masukkan ke IDS'], ['Not fitting today', 'tidak muat hari ini'], ['Re-plan?', 'Re-plan?'],
  ['No, keep the arrangement', 'Tidak, pertahankan susunan'], ['Work orders', 'Work orders'], ['Per day', 'Per hari'], ['Saved last', 'Tersimpan terakhir'],
  ['Search WO, customer, team, technician…', 'Cari WO, pelanggan, team, teknisi…'], ['Finished', 'Selesai'], ['Missed', 'Terlewat'], ['Not done yet', 'Belum dikerjakan'],
  ['Download history', 'Download history'], ['Excel', 'Excel'], ['CSV', 'CSV'], ['Later', 'Nanti'], ['No new update', 'Tidak ada update baru'],
];
// Dynamic text: [English pattern, Indonesian], [Indonesian pattern, English].
const RX = {
  id: [[/\b(\d+) jobs?\b/g, '$1 pekerjaan'], [/\b([\d.]+) h work\b/g, '$1 jam kerja'], [/\b(\d+) min drive\b/g, '$1 mnt perjalanan'], [/\bdone (\d\d:\d\d)\b/g, 'selesai $1'],
    [/\bshift (\d\d:\d\d)-(\d\d:\d\d)\b/g, 'shift $1-$2'], [/\bonline (\d+) min ago\b/g, 'online $1 mnt lalu'], [/\bChecked in (\d\d:\d\d)/g, 'Check-in $1'], [/\bChecked out (\d\d:\d\d)/g, 'Check-out $1'],
    [/\b(\d+) min on site\b/g, '$1 mnt di lokasi'], [/\b(\d+) of (\d+) teams used\b/g, '$1 dari $2 team terpakai'], [/\bstop (\d+) of (\d+)\b/g, 'kunjungan $1 dari $2'], [/\bpage (\d+)\/(\d+)\b/g, 'halaman $1/$2']],
  en: [[/\b(\d+) pekerjaan\b/g, '$1 jobs'], [/\bDibuat di GX One\b/g, 'Created in GX One'], [/\bTepat waktu\b/g, 'On time'], [/\bLebih cepat\b/g, 'Early'], [/\bBelum tiba, lewat ETA\b/g, 'Not arrived, past ETA'],
    [/\bTidak didatangi\b/g, 'Not visited'], [/\blewat ETA\b/g, 'past ETA'], [/\bmnt\b/g, 'min'], [/\bdibuat (\d)/g, 'created $1'], [/\bAlasan terlambat\b/g, 'Late reasons'], [/\bAwal shift\b/g, 'Shift start'],
    [/\bWO sebelumnya\b/g, 'previous WO'], [/\bTersimpan terakhir\b/g, 'Saved last'], [/\bselesai\b/g, 'done'], [/\bbelum selesai\b/g, 'not done']],
};

const MAP = { id: new Map(), en: new Map() }, PHR = { id: [], en: [] };
PAIRS.forEach(([en, id]) => {
  if (en !== id) { MAP.id.set(en, id); MAP.en.set(id, en); }
  if (en !== id && /\s/.test(en.trim()) && en.length >= 8) PHR.id.push([en, id]);
  if (en !== id && /\s/.test(id.trim()) && id.length >= 8) PHR.en.push([id, en]);
});
PHR.id.sort((a, b) => b[0].length - a[0].length); PHR.en.sort((a, b) => b[0].length - a[0].length);

let lang = 'en', obs = null, busy = false;
const orig = new WeakMap(), shown = new WeakMap(), oAttr = new WeakMap();
const ATTRS = ['placeholder', 'title', 'aria-label'];
const skip = el => !el || /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/.test(el.tagName) || (el.closest && el.closest('[data-noi18n],[contenteditable="true"]'));

function tr(text) {
  if (!text) return text;
  const lead = text.match(/^\s*/)[0], tail = text.match(/\s*$/)[0], core = text.trim();
  if (!core) return text;
  const hit = MAP[lang].get(core);
  if (hit != null) return lead + hit + tail;
  let out = core;
  PHR[lang].forEach(([a, b]) => { if (out.includes(a)) out = out.split(a).join(b); });
  RX[lang].forEach(([re, to]) => { out = out.replace(re, to); });
  return out === core ? text : lead + out + tail;
}
function doText(n) {
  if (skip(n.parentElement)) return;
  const cur = n.nodeValue;
  if (shown.get(n) === cur) return;          // our own translation
  orig.set(n, cur);
  const t = tr(cur);
  shown.set(n, t);
  if (t !== cur) n.nodeValue = t;
}
function doAttrs(el) {
  if (skip(el)) return;
  const o = oAttr.get(el) || {};
  ATTRS.forEach(a => {
    if (!el.hasAttribute(a)) return;
    const v = el.getAttribute(a);
    if (o['s' + a] === v) return;
    o[a] = v; const t = tr(v); o['s' + a] = t; if (t !== v) el.setAttribute(a, t);
  });
  oAttr.set(el, o);
}
function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1 || skip(root)) return;
  doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
}
// Put every text back as the screens wrote it (before switching language).
function restore(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { const o = orig.get(n); if (o != null && n.nodeValue === shown.get(n)) n.nodeValue = o; shown.delete(n); }
    else { const o = oAttr.get(n); if (o) ATTRS.forEach(a => { if (o[a] != null && n.getAttribute(a) === o['s' + a]) n.setAttribute(a, o[a]); }); oAttr.delete(n); }
  }
}

export function getLang() { return lang; }
export function setLang(l) {
  l = l === 'id' ? 'id' : 'en';
  try { localStorage.setItem('gx.lang', l); } catch (e) {}
  if (l === lang && obs) return;
  busy = true; restore(document.body); lang = l; walk(document.body); busy = false;
  try { document.documentElement.lang = l; } catch (e) {}
}
export function startI18n() {
  let l = 'en'; try { l = localStorage.getItem('gx.lang') || 'en'; } catch (e) {}
  lang = l === 'id' ? 'id' : 'en';
  try { document.documentElement.lang = lang; } catch (e) {}
  if (obs) return lang;
  obs = new MutationObserver(list => {
    if (busy) return;
    busy = true;
    try {
      list.forEach(m => {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      });
    } finally { busy = false; }
  });
  obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  walk(document.body);
  return lang;
}
