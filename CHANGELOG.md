# Changelog

## 2026-12-18 a (IDS: peta dan layar lebih ringan)

### Fixed

- Sebelumnya semua grid, route dan pin WO di peta dihapus lalu dibuat ulang setiap kali ada perubahan kecil, misalnya sinkronisasi plan dari layar lain, jawaban route OSRM, atau jawaban nama kelurahan. Sekarang `layer()` membandingkan isinya dulu. Peta hanya digambar ulang kalau isinya benar-benar berubah.
- Grid, route, lingkaran H+1, dan area gamas sekarang digambar di satu canvas Leaflet. Sebelumnya setiap elemen menjadi satu elemen SVG sendiri.
- Tile peta tidak lagi dimuat ulang di tengah animasi zoom (`updateWhenZooming: false`, `keepBuffer: 4`).
- Board tidak digambar ulang selama peta sedang digeser atau di-zoom (`mapMoving`/`uiTick` di index.html). Perubahan yang masuk selama itu digambar sekali setelah peta berhenti.
- gxtrack.js: posisi dari socket Traccar memicu gambar ulang layar paling sering sekali setiap 2 detik. Sebelumnya layar digambar ulang untuk setiap pesan posisi.
- Poll plan setiap 10 detik tidak lagi menggambar ulang layar kalau plan tidak berubah.
- Pencarian nama kelurahan:
  - Jedanya sekarang 6 detik per batch, sebelumnya 2,5 detik.
  - Hanya berjalan di layar IDS yang aktif dan sedang dilihat.
  - Tidak lagi memicu gambar ulang peta.
- gxmap.js LIVE33 dan gxtrack.js, import `?v=2026-12-18a`. gxdispatch.js `?v=2026-12-18a`. APP_V `2026-12-18a`.

## 2026-12-17 e (IDS: alarm untuk FO Maintenance, check-in lebih awal, kelurahan dan kecamatan)

### Added

- Alarm teknisi untuk FO Maintenance (role team):
  - Pop-up, bunyi dan running text alarm (berhenti lama, terlalu lama di hub, terlalu lama di lokasi) sekarang juga muncul di layar FO Maintenance.
  - FO Maintenance bisa mengisi nama yang menghubungi dan hasil konfirmasi, lalu menutup alarm. Yang dikirim hanya catatan alarm itu (action baru `idsidle` di roles.gs LIVE30), bagian plan lain tidak tersentuh.
  - Admin bisa mematikannya di Settings → Technician alarm → "Juga di layar FO Maintenance" (default menyala).
  - Alarm tetap dimunculkan oleh layar dispatcher/admin yang sedang membuka IDS, karena layar itu yang membaca tracker.
- Check-in lebih awal:
  - Check-in (dan check-out) boleh diisi sebelum shift mulai, paling awal 180 menit sebelumnya. Waktu yang lebih awal lagi ditolak sebagai salah ketik.
  - Batasnya bisa diubah admin di Settings → Early check-in (0 = tidak boleh sebelum shift).
  - Baris WO menampilkan catatan "Check-in lebih awal: hh:mm, sebelum shift mulai hh:mm".
  - Ketepatan kedatangan tetap tercatat: ETA WO pertama sudah dikunci sementara sebelum shift mulai dan mengikuti perubahan route, lalu menjadi final saat check-in atau saat shift mulai.
- Nama tempat di lokasi WO:
  - Baris Plus Code sekarang ditulis seperti Google Maps: `659P+VG Jimbaran, Kec. Kuta Selatan, Bali`. Tooltip menampilkan kelurahan/desa, kecamatan, kabupaten/kota dan provinsi.
  - Nama diambil dari Google geocoder lewat proxy (file baru `apps-script/geo.gs`, action `geo`). Setiap lokasi ditanyakan sekali, lalu disimpan di Script Properties `GX_GEO_*` (maks 4.000 lokasi, sekitar 100 KB) dan di browser.
  - Batas 900 pencarian baru per hari supaya aman di bawah kuota Google untuk akun gmail.com (1.000 per hari). Sebelum nama ditemukan, baris tetap memakai area pelanggan seperti sebelumnya.
  - Download Excel/CSV mendapat kolom Kelurahan/Desa, Kecamatan dan Kabupaten/Kota.

### Apps Script

- roles.gs LIVE30 (action `idsidle` dan routing `geo`) dan file baru geo.gs. Jalankan `gxGeoTest` sekali untuk memberi izin Maps, lalu deploy versi baru.
- gxdispatch.js dan gxdata.js, import `?v=2026-12-17e`. APP_V `2026-12-17e`.

## 2026-12-17 d (IDS: satu ETA untuk ketepatan, pilihan bahasa EN / ID)

### Changed

- Ketepatan kedatangan sekarang dinilai dengan satu ETA saja:
  - WO pertama di route memakai ETA plan, yaitu ETA yang dikunci saat shift team mulai.
  - WO berikutnya memakai ETA yang dikunci saat WO sebelumnya di route yang sama di-check-out.
- Semua tampilan yang tadinya punya dua patokan sekarang hanya punya satu, yaitu "ETA": bar ringkasan, laporan & alasan delay, TV, history, dan download. Lencana P/L di TV juga digabung menjadi satu.
- Kolom download menjadi: ETA (dikunci), ETA dikunci saat, Selisih vs ETA (menit), dan Ketepatan kedatangan.
- Untuk history sebelum versi ini: kalau baris punya ETA live, itu yang dipakai. Kalau tidak ada, dipakai ETA plan.

### Added

- Tombol bahasa **EN / ID** di header, di samping tombol Dark. Pilihan bahasa diingat per browser.
- Modul baru `gxi18n.js` menerjemahkan teks yang dikenalnya langsung di layar, yaitu menu, tombol, judul kolom, status, placeholder, dan tooltip. Teks yang belum ada di kamus, nama, angka, catatan, dan data dari GX One tetap seperti aslinya.
- Untuk menambah terjemahan, cukup tambahkan pasangan `[English, Indonesia]` ke `PAIRS` di gxi18n.js.
- gxdispatch.js, import `?v=2026-12-17d`. Ditambah gxi18n.js `?v=2026-12-17d`. APP_V `2026-12-17d`.

## 2026-12-17 c (IDS: setup team per hari)

### Changed

- Setiap plan harian sekarang menyimpan setup team-nya sendiri (`P.su`): jumlah team, hub tiap team, shift tiap team, dan jam kerja default. Mengubah setup saat board menampilkan H+1 hanya mengubah plan H+1. Plan hari ini dan history hari-hari sebelumnya tidak ikut berubah.
- Plan H+1 baru menyalin setup plan hari ini. Plan hari ini yang sudah berjalan sebelum versi ini mendapat salinan setup yang sedang berlaku sekali saja, saat pertama kali dibuka.
- Setup di Settings tetap dipakai sebagai nilai awal untuk plan yang dibuat dari nol, yaitu kalau belum ada plan sebelumnya yang bisa disalin.
- Menu Teams & crew dan Settings menampilkan dan menyimpan setup hari yang sedang dibuka di board (hari ini atau H+1).
- Untuk H+1, jumlah team boleh dikurangi walaupun team yang dihapus masih punya WO. WO-nya pindah ke daftar H+1 sampai tawaran Re-plan dijalankan. Untuk hari ini, aturan lama tetap: team yang masih punya WO tidak bisa dihapus.
- gxdispatch.js, import `?v=2026-12-17c`. APP_V `2026-12-17c`.

## 2026-12-17 b (IDS: Re-plan lewat menu dan tawaran setelah setup team H+1)

### Changed

- Tombol Re-plan dihapus dari baris kontrol board. Re-plan sekarang hanya ada di bagian bawah menu Settings (admin) dan menu Teams & crew (dispatcher, kalau admin mengizinkan perubahan setup). Fungsinya tetap sama: klik sekali lalu konfirmasi dengan klik kedua.
- Saat jumlah team, hub, atau shift team (termasuk jam kerja default) disimpan, plan H+1 diberi tanda tawaran. Di board muncul baris "Re-plan?" yang berisi daftar perubahannya, dengan dua tombol: "Ya, Re-plan …" dan "Tidak, pertahankan susunan". Kalau baris itu muncul di board hari ini, tombolnya "Buka plan …" dan mengarah ke H+1. Plan tidak berubah sebelum ada yang memilih Ya. Tawaran ini tersimpan di plan bersama, jadi terlihat di semua layar dispatcher.
- Algoritma lain tidak diubah, begitu juga drag and drop, penambahan WO baru ke team yang masih punya jam, dan Rebalance.
- gxdispatch.js, import `?v=2026-12-17b`. APP_V `2026-12-17b`.

## 2026-12-17 (IDS: plan besok stabil, semua WO open per CID)

### Fixed

- **Plan hari berikutnya teracak sendiri saat di-reload.** Plan besok yang belum diubah dispatcher sebelumnya disusun ulang penuh setiap kali data berubah, kalau sudah lebih dari 10 menit sejak plan itu dibuat. Akibatnya, reload di malam hari mengacak semua team. Sekarang, setelah plan besok terbentuk:
  - WO baru ditambahkan ke team yang masih punya jam;
  - WO yang sudah selesai dikeluarkan;
  - susunan yang ada tidak diubah.

  Yang bisa menyusun ulang hanya tombol Re-plan. Satu-satunya pengecualian adalah plan yang baru dibuat kurang dari 3 menit dan sedang menunggu waktu tempuh jalan.
- **WO yang lebih lama di CID yang sama tidak masuk IDS.** Data WO selama ini hanya menyimpan WO terbaru per CID. Kalau satu pelanggan punya beberapa WO open, WO yang lebih lama tidak tampil. Kalau WO terbaru sudah Closed, semua WO open lain milik pelanggan itu ikut hilang. Sekarang setiap WO open menjadi pekerjaan tersendiri.
- Search "kenapa tidak masuk IDS" sekarang bisa menemukan WO mana pun dengan nomor WO-nya. Untuk CID yang punya beberapa WO open, yang dijelaskan adalah WO yang belum ada di IDS.
- gxdispatch.js dan gxdata.js, import `?v=2026-12-17a`. APP_V `2026-12-17a`.

## 2026-12-16 b (IDS: ETA janji diganti ETA live)

### Changed

- Patokan kedua untuk ketepatan kedatangan sekarang **ETA live**, menggantikan ETA janji. ETA live adalah ETA yang dikunci otomatis saat WO sebelumnya di route yang sama di-check-out. Untuk WO pertama, ETA live dikunci saat awal shift. Patokan ini mengukur perjalanan dari WO sebelumnya saja, sehingga keterlambatan dari WO-WO sebelumnya tidak ikut terhitung.
- Follow-up dispatcher dan status Confirmed tidak lagi mengunci ETA.
- Kolom download "ETA janji ke pelanggan" dan "Sumber janji" diganti "ETA live (dikunci)" dan "ETA live dikunci saat" (Awal shift, atau Check-out WO sebelumnya). Lencana J di TV menjadi L.
- History 15 dan 16 Desember sebelum versi ini masih berisi ETA janji di kolom yang sekarang bernama ETA live.
- gxdispatch.js, import `?v=2026-12-16b`. APP_V `2026-12-16b`.

## 2026-12-16 (IDS: peta tidak reset, laporan ketepatan dan alasan delay)

### Fixed

- Peta IDS kembali ke tampilan awal (zoom ke semua route) setiap kali ada sinkronisasi plan bersama, yaitu saat dispatcher lain mengubah sesuatu atau layar sendiri menyimpan. Penyebabnya, layer peta dibuat ulang dengan perintah zoom-ke-semua-route. Sekarang zoom otomatis hanya terjadi saat cabang berganti atau peta baru dibuat. Posisi dan zoom yang sedang dipakai tidak diganggu.

### Added

- Bar "Ketepatan kedatangan hari ini" menampilkan persentase untuk Tepat waktu, Delay, Lebih cepat, dan Belum tiba. Persentase dihitung dari WO yang sudah bisa dinilai. Tombol "Laporan & alasan delay" membuka:
  - ringkasan per patokan (ETA plan dan ETA janji);
  - alasan keterlambatan, dengan jumlah dan persen dari WO yang terlambat;
  - tabel per team;
  - daftar WO yang terlambat, masing-masing dengan pilihan alasan dan catatan.
- Alasan diisi otomatis dari kejadian hari itu. Urutan pengecekannya: gamas yang ditangani team sebelum tiba; WO sebelumnya melebihi durasi rencana lebih dari 15 menit atau masih dikerjakan; WO pertama terlambat sejak awal shift; selain itu dianggap perjalanan lebih lama. Dispatcher bisa menggantinya dengan: Menunggu atau permintaan pelanggan, Lokasi sulit ditemukan, Kendaraan atau peralatan bermasalah, Teknisi berhenti atau tidak bergerak, atau Lainnya.
- TV monitoring menampilkan persentase di bar ringkasan.
- History menyimpan alasan keterlambatan. Tampilan per tanggal menampilkan persentase dan ringkasan alasan.
- Download Excel:
  - Kolom baru: Alasan terlambat, Catatan alasan, dan Alasan dari (Otomatis atau Dispatcher).
  - Sheet baru Ketepatan, berisi persentase per patokan dan alasan untuk hari ini.
  - Download history mendapat sheet Ketepatan dan Alasan terlambat.
- gxdispatch.js, import `?v=2026-12-16a`. APP_V `2026-12-16a`.

## 2026-12-15 d (Notifikasi update sistem)

### Added

- Tombol lonceng di header, di samping tombol Dark. Halaman membaca `version.json` dari server tiap 1 menit, dan juga saat tab kembali aktif, tanpa cache. Kalau ada versi yang lebih baru dari versi halaman yang sedang terbuka (`APP_V` di index.html), lonceng menampilkan angka merah berisi jumlah update. Kalau lonceng diklik, muncul daftar update, saran untuk reload, dan tombol "Reload sekarang".
- Cara merilis update:
  1. Tambahkan satu entri di paling atas `updates` di version.json.
  2. Ubah `version` di version.json.
  3. Ubah `APP_V` di index.html ke nilai yang sama.
  4. Upload ke GitHub, lalu jalankan `git pull` di server.

## 2026-12-15 c (IDS: WO selesai yang sempat hilang bisa kembali)

### Fixed

- WO yang sempat keluar dari list hari ini kini bisa masuk lagi ke list team teknisinya. Syaratnya GX One menunjukkan WO itu selesai hari ini oleh teknisi yang sudah di-link ke sebuah team. Sebelumnya tanda "gone" mencegah WO seperti ini kembali. Yang tetap dicegah hanya WO yang sudah di-check-out pada hari kerja sebelumnya.
- gxdispatch.js, import `?v=2026-12-15c`.

## 2026-12-15 b (IDS: WO yang sudah selesai tidak lagi hilang dari list team)

### Fixed

- WO yang sudah Closed di GX One bisa hilang dari list team kalau barisnya atau data pelanggannya tidak terbaca lagi dari data live. Sekarang plan menyimpan data ringkas setiap WO di list team hari itu: nomor WO, CID, User ID, nama, area, koordinat, job, dan prioritas. Kalau WO tersebut hilang dari data padahal statusnya tidak open lagi, WO tetap tampil di team-nya sebagai pekerjaan selesai. Drive time dan work time-nya tetap dihitung.
- Yang tetap dikeluarkan: WO yang Cancelled, dan WO yang masih ada di data dengan status open tapi tersaring oleh setting (misalnya max age atau akun Blocked).
- gxdata.js meneruskan status semua WO dari data live (`woSt`) ke IDS.
- gxdispatch.js dan gxdata.js, import `?v=2026-12-15b`.

## 2026-12-15 (IDS: ketepatan kedatangan teknisi dan tanggal WO dibuat)

### Added

- Setiap WO di list team hari ini dinilai ketepatan kedatangannya. Check-in dibandingkan dengan dua ETA yang dikunci:
  - **ETA plan:** ETA saat shift team mulai. Kalau WO baru masuk list setelah itu, dipakai ETA saat WO pertama kali masuk.
  - **ETA janji:** ETA terakhir yang dijanjikan ke pelanggan sebelum teknisi tiba. Sumbernya jendela follow-up yang diambil dispatcher setelah check-in sebelumnya, atau ETA saat status pelanggan diubah ke Confirmed.
- Hasil penilaian:
  - Tepat waktu: check-in ±30 menit dari ETA.
  - Lebih cepat: lebih dari 30 menit sebelum ETA.
  - Delay: lebih dari 30 menit sesudah ETA.
  - Belum tiba, lewat ETA: sudah lewat ETA + 30 menit tapi belum check-in (untuk hari ini).
  - Tidak didatangi: tidak pernah check-in (di history). WO yang Cancelled atau Rescheduled tidak dihitung.
- Tampil di keterangan setiap WO pada board dan list, di bar ringkasan "Ketepatan kedatangan hari ini" di atas board, di TV monitoring (lencana P/J per WO, bar ringkasan, dan 2 KPI baru), serta di history per tanggal.
- Tanggal dan jam WO dibuat di GX One tampil di keterangan WO, di TV monitoring, dan di history.
- Download Excel/CSV, baik untuk hari ini maupun history, mendapat kolom tambahan: Dibuat di GX One, ETA plan, selisih dan ketepatan vs ETA plan, ETA janji, sumber janji, serta selisih dan ketepatan vs ETA janji. Sheet Per team dan Per hari mendapat jumlah Tepat waktu, Delay, Lebih cepat, dan Tidak didatangi untuk masing-masing patokan.
- ETA plan dan ETA janji baru tersimpan mulai hari versi ini aktif. History hari-hari sebelumnya tidak punya penilaian ketepatan.
- gxdispatch.js, import `?v=2026-12-15a`.

## 2026-12-14 (IDS: download Excel/CSV untuk history WO)

### Added

- Saat membuka tanggal yang sudah lewat, tombol Excel dan CSV tersedia untuk mengunduh history hari itu.
- Saat membuka satu bulan, tombol Excel dan CSV mengunduh semua hari yang tersimpan di bulan itu dalam satu file. Hari ini tidak ikut, karena hari ini tetap memakai tombol download di board. Selama data diambil hari per hari, progresnya ditampilkan.
- Isi file:
  - Sheet Work orders: setiap WO di setiap team, berisi ETA, check-in, check-out, lama di lokasi, dan hasil akhir hari itu (Selesai, Check-in belum check-out, Terlewat, dan seterusnya). Juga berisi status teknisi, status pelanggan, status GX One, teknisi GX One, dan catatan. WO H+1 hari itu dan WO yang Cancelled atau Rescheduled ikut tercatat, masing-masing dengan alasannya.
  - Sheet Per hari: ringkasan per tanggal.
  - Sheet Per team: ringkasan per team per tanggal.
- Snapshot history sekarang juga menyimpan kartu abu-abu Cancelled dan Rescheduled hari itu. Data ini hanya ada untuk hari-hari setelah versi ini aktif.
- gxdispatch.js, import `?v=2026-12-14a`.

## 2026-12-12 (API jadwal IDS: rentang tanggal untuk history teknisi dan 404 kalau kosong, schedule.gs LIVE33)

Permintaan tim IT GX One. Tampilan dan perilaku IDS tidak berubah.

### Added

- Parameter `startDate` dan `endDate`: semua WO di list IDS dari tanggal awal sampai tanggal akhir, maksimal 93 hari per request, hari terbaru dulu (`sort=asc` untuk sebaliknya). Dipakai GX One untuk history pekerjaan teknisi 7, 30, 60 hari atau rentang bebas. Semua filter lama tetap berlaku (`employeeId`, `status`, `typeCodes`, dan lain-lain). `latestOnly=true` menampilkan satu WO sekali saja, dari hari terakhirnya. `/work-orders/{woNumber}` juga menerima rentang.
- Arsip harian: hari yang keluar dari salinan Drive 3 hari ditulis ke file sendiri di folder Drive "IDS schedule archive (jangan diubah)", lalu dibaca beberapa file sekaligus (Drive API) untuk rentang tanggal. Fungsi `gxScheduleArchiveNow` mengarsipkan hari yang ada sekarang; `gxScheduleRangeTest` mengukur lama jawaban.
- Filter `employeeId`, `typeCodes`, `companyOffice` dan CID dicek dulu di data mentah, jadi rentang panjang hanya menyusun WO yang memang lolos filter.

### Changed

- Kalau tidak ada WO yang cocok (tanggal kosong, filter tanpa hasil, halaman di luar `totalPage`), jawabannya sekarang HTTP 404 `Result not found` dengan `result: []` dan pagination total 0. Sebelumnya 200 dengan `result: []`.
- History tersedia mulai 11 Desember 2026 (hari tertua yang masih ada di salinan Drive saat arsip pertama dijalankan).

## 2026-12-11 b (IDS lebih cepat saat load dan Re-sync, wo.gs LIVE32)

### Changed

- Penyebab utama IDS lemot: proxy membaca seluruh WO open dari GX One satu halaman per satu (6 list, masing-masing beberapa halaman), lalu mengonfirmasi sampai 25 WO yang keluar list satu per satu, dan semua itu dikerjakan di dalam request layar yang kebetulan datang saat snapshot sudah lewat 55 detik. Layar itu harus menunggu seluruh pembacaan selesai. Pagination sendiri sudah dipakai sejak awal (200 WO per halaman), jadi masalahnya bukan di situ.
- Halaman list GX One sekarang dibaca paralel: halaman 1 keenam list sekaligus, lalu sampai 3 halaman per list sekaligus. Konfirmasi WO yang Closed/Cancelled juga sekaligus. Di simulasi test, baca list turun dari 9 round trip menjadi 3, dan refresh penuh dengan 40 WO Closed turun dari 34 menjadi 4. Hasil snapshot identik dengan cara lama.
- Buka halaman IDS dan Re-sync data tidak lagi menunggu GX One: layar langsung memakai snapshot terakhir di proxy (maksimal 30 menit), lalu meminta snapshot baru di belakang layar kalau yang lama sudah lewat interval baca. Board diperbarui sendiri begitu data baru siap. Poll tiap 60 detik tetap seperti biasa.
- Fungsi baru `gxWoSpeedTest` untuk mengukur lama baca sebelum dan sesudah di data asli. Script property opsional `GX_WO_PARALLEL=off` untuk kembali ke cara lama.
- Logika plan IDS, aturan WO, dan bentuk data tidak berubah. gxdata.js, import `?v=2026-12-11a`.

## 2026-12-11 (API jadwal IDS untuk GX One: id WO Closed dan filter tanggal, schedule.gs dan wo.gs LIVE31)

Permintaan tim IT GX One. Tampilan dan perilaku IDS di dashboard tidak berubah; yang berubah hanya API untuk GX One.

### Fixed

- `id` WO menjadi `null` setelah WO Closed. Penyebabnya: proxy hanya membaca WO yang masih open dari GX One, dan setiap pembacaan mengganti seluruh daftar ID, jadi WO yang sudah Closed kehilangan ID-nya. Sekarang ID disimpan di snapshot jadwal begitu pertama kali diketahui (ikut tersimpan di Drive), daftar ID di cache digabung (bukan diganti) dan disimpan 7 hari setelah WO terakhir terlihat, dan WO yang ID-nya belum pernah terbaca dibaca sekali dari GX One `/work-orders/{woNumber}`.
- Filter `date` memunculkan pekerjaan dari tanggal lain. Ada empat sumber: WO H+1 ikut secara default, WO kemarin yang belum check-out ikut secara default (`carriedOver`), `endDate` selalu diisi hari berikutnya sehingga setiap WO terlihat masuk dua hari kalau GX One memfilter memakai rentang `startDate`–`endDate`, dan plan besok yang disusun dispatcher di board hari ini pada malam hari menimpa daftar hari ini. Sekarang:
  - daftar tanggal X hanya berisi WO di route team pada list IDS tanggal X;
  - WO H+1, WO batal, dan sisa kemarin hanya ikut kalau diminta (`includeDeferred=true`, `includeCancelled=true`, `includeCarriedOver=true`);
  - `startDate` dan `endDate` adalah tanggal mulai dan selesai pekerjaan itu sendiri, jadi `endDate` hanya jatuh di hari berikutnya kalau pekerjaannya memang lewat tengah malam;
  - WO yang check-in-nya sebelum tanggal X tidak dihitung sebagai pekerjaan tanggal X;
  - daftar satu hari dikunci setelah 19:00 waktu lokal (atau 60 menit setelah shift terakhir selesai). Setelah itu hanya check-in, check-out dan status GX One WO hari itu yang diperbarui.
- `/work-orders/{woNumber}` tanpa `date` sekarang mencari di hari ini, besok, lalu 3 hari ke belakang, supaya WO yang sudah Closed masih bisa ditelusuri.

### Perlu diperhatikan tim GX One

- Default `includeDeferred` berubah dari `true` menjadi `false`, dan WO kemarin yang belum selesai tidak lagi ikut otomatis. Kalau aplikasi GX One masih membutuhkannya, tambahkan parameternya.
- Endpoint, header, token, dan bentuk jawaban tetap sama. Gateway dan nginx tidak perlu diubah.

## 2026-12-09 b (Role management: pesan error yang sebenarnya, roles.gs LIVE29)

### Fixed

- Role management menampilkan "The Apps Script proxy did not answer" setiap kali ada error di dalam proxy. Errornya sendiri tidak pernah muncul, karena Google membalas dengan halaman HTML yang tidak bisa dibaca browser. Mulai roles.gs LIVE29, semua error di doGet dan doPost dibalas dalam bentuk JSON berisi alasannya.
- Kalau Script Properties penuh (batasnya sekitar 500 KB), pesan error ikut menampilkan pemakaiannya per kelompok, misalnya GX_IDS_WWR_*, GX_ETA_*, dan GX_USERS. Fungsi baru `gxStorageReport` bisa dijalankan manual dari editor Apps Script untuk melihat laporan yang sama.
- Simpan user sekarang menunggu lock sampai 30 detik (sebelumnya 10 detik), karena layar IDS yang terbuka memakai lock yang sama saat menyimpan plan. Kalau masih sibuk, muncul pesan untuk mencoba lagi, bukan error.
- gxdata.js, import `?v=2026-12-09b`.

## 2026-12-09 (CSAT: tema komentar negatif mengikuti periode)

### Fixed

- Kartu "Recurring themes in negative feedback" sebelumnya berisi teks tetap yang ditulis sekali dan tidak pernah berubah. Yang berubah ikut periode hanya angka komentarnya. Sekarang tema dihitung dari komentar 3★ ke bawah di periode yang dipilih, pakai kata kunci bahasa Indonesia dan Inggris. Tiap tema menampilkan jumlah komentar, persentase, dan 2 contoh komentar asli. Tema diurutkan dari yang paling banyak, dan komentar yang tidak cocok dengan tema mana pun juga disebutkan jumlahnya.
- Komentar CSAT sebelumnya diambil dari 400 komentar terbaru sepanjang masa, baru kemudian difilter per bulan, sehingga bulan-bulan lama hampir kosong. Sekarang komentar diambil langsung per bulan, maksimal 3.000 per bulan. Untuk "All" tetap 400 komentar terbaru.
- Kartu "Where customers answer from" (device dan browser) sekarang mengikuti bulan yang dipilih.
- gxdata.js, import `?v=2026-12-09a`.

## 2026-12-08 (IDS: WO Closed, Cancelled dan Rescheduled tetap di list team)

### Changed

- WO yang Closed (atau Checked Out) di GX One tetap di list team sampai akhir hari, dan drive time serta work time-nya tetap dihitung.
- WO yang di-assign langsung di GX One ke teknisi yang sudah di-link ke team, lalu Closed hari itu, masuk ke list team tersebut walaupun tidak pernah ada di plan IDS (juga kalau WO itu sebelumnya ada di H+1). Posisinya mengikuti jam check-in atau jam closed.
- WO yang Cancelled di GX One atau di-Cancel di IDS keluar dari route, jadi tidak ada drive time maupun work time dan ETA berikutnya maju. Kartu abu-abu bertanda CANCELLED tetap tampil di posisi lamanya sampai akhir hari.
- WO Rescheduled (status Pending atau Rescheduled di GX One, atau "Asks to reschedule" di IDS) juga keluar dari route tanpa drive time dan work time. Kartu abu-abu RESCHEDULED tetap tampil di list team, dan WO-nya masuk ke H+1 sebagai pekerjaan biasa. Ini hanya berlaku saat statusnya berubah. WO yang sudah Pending ketika dimasukkan dispatcher ke sebuah team tetap di team itu.
- Status "Rescheduled" atau "Re-scheduled" di GX One sekarang dianggap sama dengan Pending. Ejaan "Canceled" dan "Cancelled" dua-duanya dikenali.
- Kartu abu-abu hilang kalau WO-nya dikembalikan ke team (restore atau dipindah dispatcher), dan direset saat hari berganti.
- gxdispatch.js dan gxdata.js, import `?v=2026-12-08a`.

## 2026-12-05 b (Peta IDS: mode fokus per team)

### Added

- Klik ikon teknisi atau salah satu pin WO di peta IDS: team itu (teknisi, WO-nya dan garis rutenya) tetap jelas, teknisi dan WO team lain dibuat transparan (20%). Label "Fokus: <team>" muncul di kiri bawah peta. Klik ikon/pin yang sama lagi, klik area kosong peta, atau tombol ✕ di label untuk menampilkan semua lagi. Klik teknisi tetap membuka riwayat jejaknya.
- gxdispatch.js dan gxmap.js LIVE32, import `?v=2026-12-05b`.

## 2026-12-05 (Plus Code di kartu WO, layer peta Satellite dan Dark)

### Added

- **Plus Code** (alamat digital Google) di bawah CID pada kartu WO di board dan di tampilan list, contoh `85P8+9W Kerobokan Kelod, Bali`. Klik untuk melihat WO itu di peta. Kode lengkap (contoh `6P3Q85P8+9W`) ada di tooltip, di popup WO pada peta, dan di kolom **Plus Code** laporan Excel/CSV. Dihitung langsung dari koordinat WO (algoritma Open Location Code), tanpa memanggil Google.
- Pilihan layer peta (tombol kiri atas, di bawah zoom): **Street (OSM)**, **Satellite** (foto satelit Esri dengan nama jalan dan tempat), **Dark / night** (peta OSM versi gelap). Pilihan tersimpan di browser.
- Layer traffic belum ada: semua penyedia data lalu lintas (Google, TomTom, HERE) butuh API key berbayar.
- gxdispatch.js dan gxmap.js LIVE31, import `?v=2026-12-05a`. Tes: `tests/pluscode.test.mjs`.

## 2026-12-04 b (API jadwal IDS: id WO, startDate/endDate, konfirmasi pelanggan bahasa Inggris)

### Changed

- Setiap WO di API jadwal punya **`id`**: ID work order di GX One (contoh `127001-91d4f719-…`). wo.gs LIVE30 menyimpannya saat membaca daftar WO GX One.
- **`startDate`** dan **`endDate`** (di luar dan di dalam blok `ids`): tanggal jadwal dan hari berikutnya (H+1), supaya pekerjaan yang mulai malam dan selesai lewat tengah malam tetap tampil di aplikasi teknisi. Tambahan `ids.startAt` dan `ids.endAt` (check-in/ETA dan check-out/perkiraan selesai).
- Query `date` hari ini juga mengembalikan WO kemarin yang belum selesai (`ids.carriedOver: true`), kecuali WO itu sudah ada di jadwal hari ini.
- **`customerConfirmation`** sekarang bahasa Inggris dan sama dengan pilihan di board IDS: `notContacted` Not contacted, `confirmed` Confirmed, `noAnswer` No answer, `rescheduleRequested` Asks to reschedule, `cancelled` Cancelled. Kode lama (`none`, `ok`, `noresp`, `resched`, `cancel`) tidak dipakai lagi.
- schedule.gs LIVE30, wo.gs LIVE30, SCHEDULE_API.md, koleksi Postman. Tes: `tests/schedule_api.test.mjs`.

## 2026-12-04 (IDS: Locate, laporan Excel/CSV, riwayat jejak teknisi, ikon teknisi)

### Fixed

- Tombol **Locate** di board list WO tidak melakukan apa-apa saat tampilan **Board** (tidak ada peta). Sekarang tampilan pindah ke **Side by side** (layar lebar) atau **Map**, lalu peta zoom ke titik WO dan membuka popupnya.

### Added

- Tombol **Locate team** di kepala tiap team (board dan list): zoom ke posisi teknisi GX One saat ini dengan cincin kuning. Abu-abu "No position" kalau team belum punya teknisi atau posisinya belum ada.
- Tombol **↓ Excel** dan **↓ CSV** di board IDS. Excel berisi sheet Work orders (semua WO termasuk H+1 dan Cancelled: team, teknisi, status WO, status teknisi, check-in, check-out, lama di lokasi, ETA, jarak, link Google Maps), Per team, Cek koordinat, Alarm teknisi, Log perubahan. CSV berisi sheet Work orders. Modul baru `gxexport.js`.
- Sheet **Cek koordinat**: jarak teknisi ke titik WO saat GX One mencatat tiba. Di atas 150 m ditandai "Titik WO kemungkinan melenceng".
- Popup WO di peta: koordinat dan link **Buka di Google Maps**.
- **Riwayat jejak teknisi**: klik teknisi di peta IDS. Di bawah peta muncul pilihan hari (7 hari), Play, Pause, Stop, kecepatan dan slider jam. Proxy (track.gs LIVE29) menyimpan titik posisi ke spreadsheet IDS History, sheet "Trail yyyy-MM-dd", 35 hari.
- Ikon teknisi: berdenyut saat online, abu-abu transparan saat offline, sirene merah berkedip saat ada alarm "berhenti lama", "lama di WO" atau "di kantor" (dari pengaturan alarm IDS).
- gxdata.js, gxdispatch.js, gxmap.js, gxtrack.js LIVE29, import `?v=2026-12-04a`. Tes: `tests/export.test.mjs`.

### Catatan

- OpenStreetMap dan Google Maps memakai sistem koordinat yang sama (WGS84), jadi tidak ada geseran peta. Kalau teknisi berhenti jauh dari titik WO, biasanya titik service location di GX One yang salah. Pakai sheet Cek koordinat dan link Google Maps untuk membetulkannya di GX One.

## 2026-12-03 b (Login satu pintu dengan email)

### Changed

- Halaman login baru: semua role (Admin, Dispatcher, Viewer, FO Maintenance) masuk dengan **Sign in with Google** memakai email yang terdaftar di Role management. Admin tidak lagi diminta access key lalu login Google kedua kali.
- Proxy (roles.gs LIVE28): action `login` mengecek ID token Google (tokeninfo, client ID dashboard, email terverifikasi, belum kedaluwarsa), lalu mencari email itu di Role management. Email tidak terdaftar atau akun nonaktif ditolak.
- Admin sekarang membaca file CSV Drive lewat proxy, sama seperti role lain (tidak ada popup Google Drive lagi).
- Role management: kolom **Email** (wajib untuk user baru, unik, disimpan huruf kecil). User lama tanpa email ditandai merah sampai emailnya diisi. "New key" menjadi "New backup key": membuat user keluar di semua perangkat.
- Access key tetap bisa dipakai sebagai cadangan ("Use an access key instead" di halaman login).
- gxdata.js LIVE28, import `gxdata.js?v=2026-12-03b`.
- Tes: `tests/login.test.mjs`.

### Fixed

- FO Maintenance tidak bisa mengubah nama team di **plan besok** (dan di plan yang ditampilkan sebagai salinan). Layar view-only menampilkan salinan plan, dan salinan itu tidak dikenali sebagai plan bersama. Sekarang plan dicari per cabang dan tanggal. gxdispatch.js LIVE28, import `gxdispatch.js?v=2026-12-03b`. Tes: `tests/team_key.test.mjs`.

## 2026-12-03 (Role baru: FO Maintenance)

### Added

- Role **FO Maintenance** (`team`) di Role management. Seperti Viewer (hanya melihat menu yang dicentang), tetapi di board IDS boleh mengubah **nama team** dan **teknisi GX One** tiap team (pasang, lepas, "ikuti GX One") untuk plan hari ini dan besok.
- Proxy: action `idsteam` (roles.gs LIVE27). Hanya nama dan teknisi satu team yang disimpan; rute, urutan, status, ETA dan pengaturan tidak bisa diubah oleh role ini. Simpan plan biasa (`ids`), history, tracking, snapshot jadwal dan AI tetap ditolak untuk role ini.
- Tes: `tests/ids_team.test.mjs`.

## 2026-12-02 e (API jadwal: token di header Authorization, dokumentasi Postman)

### Changed

- API jadwal untuk GX One sekarang lewat gateway Cloudflare Worker (`gateway/ids-api-worker.js`): `GET /api/v1/work-orders`, `/api/v1/work-orders/cid/:cid`, `/api/v1/work-orders/:woNumber`, dengan token di header `Authorization`. HTTP status mengikuti `status.code`.
- Gateway meneruskan token ke proxy di body POST (`action: schedule`). Proxy menolak token di URL (GET `?action=schedule&key=` sekarang 400). Gateway juga menolak `?key=` dan `?token=`.
- roles.gs dan schedule.gs LIVE26.

### Added

- Dokumentasi Postman: `postman/IDS_Schedule_API.postman_collection.json` dan environment-nya, dengan contoh jawaban 200, 400, 401, 404.

## 2026-12-02 d (API jadwal: dokumentasi untuk tim IT GX One)

### Changed

- API jadwal dipanggil langsung ke Apps Script: `?action=schedule&path=work-orders` (juga `work-orders/cid/:cid` dan `work-orders/:woNumber`) dengan token di parameter `key`. Path setelah `/exec` tidak dipakai, karena Google lalu meminta login. Tidak perlu gateway di server dashboard.
- Token boleh berawalan `Bearer `.

## 2026-12-02 c (API jadwal IDS untuk GX One dan GX Technician)

### Added

- **API jadwal IDS** (`apps-script/schedule.gs`, panduan di `SCHEDULE_API.md`): urutan kunjungan WWR dan WCM per team, ETA, jendela 2 jam, perkiraan selesai, waktu tempuh dan jarak dari stop sebelumnya, hub, jam shift, check-in/out, konfirmasi pelanggan, catatan dispatcher, dan peringatan. Bentuk jawaban mengikuti API Work Order GX One (`status`, `result`, `pagination`); data IDS ada di blok `ids`.
- Endpoint `/work-orders`, `/work-orders/cid/{cid}`, `/work-orders/{woNumber}`, dengan filter tanggal, jenis, cabang, employee ID teknisi, team, dan status.
- Layar IDS mengirim jadwal hari ini (saat berubah dan tiap 5 menit) dan jadwal besok (saat tampilan Besok dibuka).
- Kunci khusus GX One: jalankan `gxScheduleKey` di Apps Script.

## 2026-12-02 b (CSO workload November)

### Fixed

- **CSO workload** (Chat omnichannel) kosong untuk November: di export November kolom CSO berisi "-" dan nama agen ada di kolom L **Created By MyGX App**. Agen sekarang diambil dari CSO, atau dari kolom L kalau CSO kosong.
- Versi a (2026-12-02) mengira "Created By" kolom baru dan memindah urutan kolom. Itu salah baca: "Created By MyGX App" dan "Via Origin" masing-masing satu kolom. Pemindahan itu dibatalkan; susunan kolom tiket tidak berubah sejak Januari 2026, kecuali "Solved by Dispatcher" (sudah ditangani sejak 18 November).

## 2026-12-01 o (Early stop: tanpa Expiration)

### Changed

- **Early stop** sekarang: pelanggan yang start date-nya kurang dari 3, 6, atau 12 bulan sebelum tanggal data, dan statusnya sekarang Termination atau Blocked. Expiration dan Grace tidak dipakai untuk umur, karena letaknya setelah akhir kontrak.
- **Change ownership, relokasi, dan swap ditandai dan tidak dihitung**, dengan daftar akunnya. Akun yang melanjutkan memakai start date lama, jadi tidak dianggap pelanggan baru.
- Daftar akun yang berhenti ikut ditampilkan di Growth & churn.

### Removed

- Rumus dan tabel Early stop dari versi n (berdasarkan Expiration).

## 2026-12-01 n (Growth & churn: pelanggan yang berhenti dalam 3, 6, dan 12 bulan)

### Added

- **Growth & churn (Retail dan Intracity):** jumlah pelanggan yang berhenti ≤ 3, ≤ 6, ≤ 12 bulan, persentase per bulan mulai, per kota, per paket, per bulan berhenti, dan rekonsiliasi dari seluruh data Termination.
- **Executive overview dan PDF-nya:** ringkasan yang sama untuk Retail.
- Lama berlangganan = Start Date sampai Expiration (Grace kalau Expiration kosong atau sebelum Start Date). Tepat 3, 6, atau 12 bulan dihitung di dalamnya. Blocked dihitung terpisah.
- Swap, relokasi, akun yang dilanjutkan akun lain, dan data ganda tidak dihitung berhenti. Total diperiksa otomatis; kalau tidak cocok, muncul peringatan dan ringkasan di Executive overview tidak ditampilkan.
- `tests/early_stop.test.mjs`.

## 2026-12-01 m (IDS: update tanpa reload layar)

### Fixed

- Saat layar dispatcher lain lebih dulu menerima WO baru, board dan peta tidak lagi dihapus dan dibangun ulang. Plan dari layar lain ditampilkan setelah WO-nya juga ada di layar ini, biasanya dalam beberapa detik. Posisi scroll, zoom peta, dan form yang terbuka tetap.
- Kalau data WO belum datang dalam 20 detik, board terakhir tetap tampil (tidak bisa diklik) dengan tulisan **Memuat WO terbaru…**.
- Break, problem, outage, nama team, teknisi, dan pindah kartu yang dilakukan selama menunggu tetap digabung ke plan terbaru.

### Changed

- Data baru tidak masuk selama kartu sedang digeser (paling lama 20 detik).

## 2026-12-01 l (IDS: peta per jenis WO, menu geser, info HP teknisi)

### Changed

- **Peta IDS WWR hanya menampilkan teknisi WWR, IDS WCM hanya teknisi WCM**: tracker team di plan hari ini, dan teknisi yang mendapat WO jenis itu untuk hari ini di GX One. Teknisi yang mendapat keduanya muncul di keduanya.
- Ikon teknisi lebih kecil (30 ke 22 px) dan hanya inisial teknisi, tanpa label nama.
- Menu utama kembali geser (pop-up) di semua ukuran layar.

### Added

- Menunjuk ikon teknisi menampilkan nama, team, baterai, status charge, jenis device, dan umur posisi. Perlu `track.gs` LIVE17.

## 2026-12-01 k (IDS: partner team dan jam asli GX One)

### Added

- **Partner terisi otomatis** dari daftar anggota team di detail WO GX One, berikut tracker-nya.
- **Jam check-in dan check-out GX One** diambil dari laporan teknisi di detail WO. Kalau detailnya belum terbaca, dipakai cara sebelumnya.
- Detail dibaca hanya kalau WO berubah, paling banyak 15 WO sekali baca; yang baru check-in atau check-out didahulukan.

### Changed

- Check-in yang sudah ada saat proxy baru mulai membaca tidak lagi dikira baru hari ini; jamnya menunggu detail WO.

## 2026-12-01 j (IDS: nama team dan tracker mengikuti GX One)

### Added

- **Nama team, teknisi, dan tracker GX One terisi otomatis** dari teknisi yang ditugaskan di WO GX One. Tanda **GX** di header team. Pilihan manual tidak ditimpa; tombol **ikuti GX One** mengembalikannya.
- `gxWoTeamTest` (wo.gs): mengecek apakah GX One mengirim semua anggota team, bukan hanya satu teknisi.

## 2026-12-01 i (IDS: check-in dan check-out siapa duluan)

### Changed

- Check-in dan check-out diambil dari **tracker atau GX One, mana yang lebih dulu tercatat di IDS**, berikut jamnya. Yang sudah tercatat tidak diganti oleh sumber satunya.
- Check-in dari GX One bertanda **GX** dan memicu alert follow-up pelanggan berikutnya, sama seperti check-in tracker.
- Check-in GX One sebelum teknisi sampai lokasi tidak membuat tracker mencatat check-out: tracker harus pernah melihat teknisi di lokasi dulu.

## 2026-12-01 h (IDS: plan per tanggal dan history)

### Added

- **Plan besok otomatis** per area dari WO H+1, terpisah dari plan hari ini, dan menjadi plan hari ini saat tanggal berganti.
- **Filter tanggal, bulan, tahun** di atas board, dengan history per hari: team, nama teknisi, WO, dan statusnya (`apps-script/history.gs`).
- Tanda **TERLEWAT** untuk WO yang tidak selesai di hari sebelumnya.

### Changed

- Nama team dan teknisi tersimpan per tanggal dan per cabang, bukan di Settings.
- WO baru tidak lagi ditaruh di jam yang sudah lewat; kalau tidak muat hari ini, masuk H+1.
- Pending masuk ke team kalau date of work sama dengan tanggal plan.
- Ganti hari di satu cabang tidak lagi menghapus status WO cabang lain.
- Kartu TERTAHAN diganti panel WO TERTAHAN saat hari berganti.

## 2026-12-01 g (IDS: teknisi mengikuti alur harian dispatcher)

### Changed

- **Mengisi nama team menghubungkan teknisi dan tracker-nya**; mengosongkan nama melepasnya. Teknisi juga bisa dipilih lewat **+ teknisi** di header team, di board dan list.
- **Menghubungkan teknisi tidak mengubah plan area.** Hanya penugasan di GX One setelah team terhubung yang memindahkan WO.
- `gxTrackerOn` bisa dijalankan sebelum ada team yang berisi teknisi.

## 2026-12-01 f (IDS: plan besar tetap cepat)

### Fixed

- Plan bersama yang melewati 100 KB tidak lagi gagal masuk cache proxy, sehingga tidak dibaca dari puluhan Script property di setiap penyegaran layar. Cara penyimpanan plan tidak berubah.
- Isi teknisi otomatis tidak lagi mencocokkan nama team yang lebih panjang dari nama teknisi (misalnya "Armaji" dengan "Arma").
- `gxStatus` menampilkan ukuran plan dan kapan terakhir disimpan.

## 2026-12-01 e (IDS: hubungkan teknisi lebih cepat)

### Added

- **Isi teknisi otomatis dari nama team** di Team details, dan daftar lengkap teknisi GX One (tanpa lokasi) sebelum tracker dinyalakan. Tidak menyimpan sendiri.
- `gxStatus` menampilkan jumlah team yang terhubung dari jumlah team.

### Fixed

- Panel WO BARU menulis "Upload file WO" untuk WO yang masuk dari GX One.

## 2026-12-01 d (IDS: jam tiba GX One)

### Added

- **Jam tiba menurut GX One** sebagai pembanding check-in, di kartu WO dan panel VALIDASI GX ONE. Tidak mengubah status, urutan, atau ETA. Aktif bersama tracker GX One.

## 2026-12-01 c (IDS: teknisi GX One lewat employee ID)

### Changed

- Team, WO, dan tracker GX One dicocokkan lewat **employee ID**; nama hanya cadangan. Hubungan yang dibuat tanpa ID tetap berlaku lewat nama.
- Lokasi teknisi hanya dikirim ke layar untuk yang punya WO, sudah tiba hari itu, atau dihubungkan ke team.
- Nomor versi ditulis di baris pertama `wo.gs`, `roles.gs`, `track.gs`, `gxdispatch.js`, `gxdata.js`, dan `gxtrack.js`.

## 2026-12-01 b (IDS: tracker internal GX One)

### Added

- **Tracker GX One** sebagai pengganti Traccar, lewat proxy (`apps-script/track.gs`). Nonaktif sampai `GX_TRACK_SOURCE` = `gxone`; sampai saat itu Traccar tetap dipakai. Token tracker tidak pernah sampai ke browser.
- Tracker team mengikuti teknisi yang dihubungkan di Team details. Auto check-in, auto check-out, gangguan massal, dan alarm teknisi memakai posisi GX One.
- `gxTrackTest` untuk memeriksa keempat endpoint tracker. Langkah pasang di **TRACKER_SETUP.md**.

## 2026-12-01 (IDS: alert jadi running text, info bisa disembunyikan, zoom peta)

### Changed

- **Alert follow-up pelanggan dan alarm teknisi tidak lagi muncul sebagai pop-up berkedip.** Semua alert berjalan sebagai running text tipis di bawah layar, termasuk di tampilan Map. Arahkan kursor untuk menghentikan teks, klik untuk membuka form penanganannya. Alert tetap ada sampai ditangani atau selesai sendiri. Isian nama agent dan hasil konfirmasi sama seperti sebelumnya.
- **Suara alert: kring telepon 3 kali** untuk setiap alert baru, tidak berulang setiap 30 detik.
- **Info & legenda** (Shared, Technicians, Road, WO per cell, Card colour, Map, Legend, Opacity, dan penjelasan Jobs) tersembunyi secara default. Tombol **Info & legenda** menampilkannya; pilihan disimpan per browser. Kalau ada masalah (plan bersama atau tracker terputus, waktu jalan belum siap), baris terkait tetap muncul.
- **Zoom peta dengan roda mouse aktif langsung** seperti sebelum 27 November, di IDS dan Customer map.

## 2026-11-30 (IDS: work order live dari GX One)

### Added

- **IDS bisa membaca WO WWR dan WCM langsung dari API GX One** lewat proxy (`apps-script/wo.gs`), diperbarui setiap sekitar 1 menit di board dan arrivals TV. WO baru masuk plan dengan tanda BARU; WO Closed dan Cancelled keluar dari plan tanpa menunggu upload.
- **Teknisi GX One**: team dihubungkan ke teknisi di Team details, dan WO yang ditugaskan ke teknisi itu di GX One masuk ke team-nya. Tanpa hubungan, pembagian IDS tidak berubah.
- **IDS tanpa CSV**: di mode live, IDS dan arrivals TV dibangun hanya dari API WO (koordinat, nama, User ID, area, produk, status akun). Google Drive, file pelanggan, file WO, dan Google sign-in tidak dipakai di halaman IDS.
- Begitu token dipasang di proxy, IDS langsung live (`GX_WO_MODE` = `off` untuk kembali ke file WO). Layar versi lama yang belum di-reload tidak bisa mengubah plan bersama.
- **Mode uji (compare), opsional**: IDS tetap memakai file WO, dan admin melihat beda GX One dengan file (jumlah, WO yang hanya ada di satu sisi, beda WO Created, priority, kategori).
- **Cek langsung di GX One** di pencarian IDS: kalau WO tidak ada di jadwal, dispatcher bisa melihat status WO terbaru per CID atau per nomor WO, berikut alasan WO itu tidak ada di IDS.
- Baris status **LIVE dari GX One** atau **DATA LIVE TERPUTUS** di bawah kotak pencarian IDS, termasuk jumlah WO yang tidak otomatis masuk dan alasannya.
- **WO selesai di GX One** (Closed, atau In Progress yang sudah Checked Out di aplikasi teknisi) otomatis menjadi Checked out di plan. WO itu tetap di rute sampai akhir hari supaya ETA berikutnya tetap benar.
- **Validasi tracker dengan GX One**: kartu dan panel menampilkan check-in / check-out yang belum sesuai dengan status WO di GX One. Posisi WO tidak berubah. Check-out kemarin yang belum sesuai tampil sebagai kartu TERTAHAN di urutan team yang sama.
- Baris status menampilkan **perubahan terakhir** (WO baru, selesai, berubah) per WWR dan WCM. Tab yang baru aktif atau kembali online langsung membaca data terbaru.
- Pengaman: daftar tidak lengkap, status tidak dikenal, atau jumlah yang turun tiba-tiba tidak mengubah plan.

### Admin

- Langkah pasang di **WO_LIVE_SETUP.md**. Sampai dipasang, dashboard tetap memakai file WO seperti sebelumnya.

## 2026-11-27 c (Halaman survei responden: tampilan GX dan perbaikan logika lompat)

### Fixed

- **Survei dengan logika lompat bisa macet.** Di `survey.html`, pertanyaan pilihan ganda, dropdown, atau Ya/Tidak yang memakai "Lompat ke pertanyaan berdasarkan jawaban" berhenti dengan error saat responden menekan OK, sehingga survei tidak bisa dikirim. Contohnya template "Kunjungan teknisi". Survei tanpa logika lompat tidak terdampak.

### Changed

- Halaman responden mengikuti tampilan baru: judul dan pertanyaan memakai Space Grotesk, label dan angka JetBrains Mono, cahaya kuning yang bergerak pelan di latar, garis cahaya di atas, progress bar menyala, opsi jawaban muncul bergantian, tombol OK berbentuk pil dengan kilau saat disorot, serta centang beranimasi saat memilih. Efek hover hanya aktif di perangkat dengan mouse, jadi di HP pilihan tidak bergeser setelah disentuh. Semua animasi mati otomatis kalau perangkat memakai pengaturan "kurangi gerakan".
- Latar gelap memakai hitam GX #0B0B0A.
- Survei baru otomatis memakai **kuning GX #F9C900 dengan latar gelap**. Warna kuning ada di urutan pertama pilihan warna. Survei yang sudah ada tetap memakai warnanya masing-masing.

## 2026-11-27 b (Tampilan baru: tema GlobalXtreme, mode gelap/terang, IDS Board / Map / Side by side)

### Changed

- **Tampilan baru di semua halaman** dengan warna GlobalXtreme: hitam dan kuning **#F9C900**. Font: Space Grotesk (judul dan angka besar), Inter (teks), JetBrains Mono (label dan tabel). Kartu, tombol, menu, filter, dan tabel memakai sudut membulat dan jarak yang lebih lega.
- **Mode gelap dan terang**: tombol Light/Dark di kanan atas. Pilihan disimpan per browser; default gelap. Warna teks, garis, latar, label status (hijau, merah, kuning, ungu), dan grafik disesuaikan supaya tetap terbaca di kedua mode.
- **Animasi**: kartu muncul bergantian dari bawah, angka KPI berhitung naik, kartu terangkat dengan garis kuning saat disorot, garis cahaya kuning di header. Halaman IDS dan arrivals board **tanpa** animasi kartu dan hitungan supaya tidak mengganggu dispatcher. Semua animasi mati otomatis kalau perangkat memakai pengaturan "kurangi gerakan".
- **Menu samping** selalu terbuka di layar lebar (1280 px ke atas). Di layar lebih kecil tetap menu geser seperti sebelumnya.
- Warna seri grafik dibuat lebih terang (merah, hijau, biru, oranye, ungu) supaya terlihat di latar gelap maupun terang, termasuk di PDF.
- **IDS: pilihan tampilan Board / Map / Side by side** di atas peta:
  - **Board**: daftar WO saja. Filter dan team setup tetap ada, peta disembunyikan.
  - **Map**: peta besar. Pop-up alarm teknisi dan follow-up pelanggan tetap muncul.
  - **Side by side** (default di layar lebar): peta diam di kiri, dispatch board di-scroll di kanan.
  Pilihan disimpan per browser.
- **Peta tidak lagi ikut zoom saat halaman di-scroll.** Zoom dengan roda mouse aktif setelah peta diklik, dan mati lagi saat kursor keluar dari peta. Tombol +/−, double-click, cubit (pinch) dan geser tetap seperti biasa. Berlaku untuk Customer map dan IDS.

### Tidak berubah

- Semua perhitungan, filter, sinkronisasi IDS, alarm teknisi, auto check-in, tracking, role, survei, dan Download PDF. Perubahan ini hanya menyentuh tampilan.

## 2026-11-27 (Surveys: survey builder, terhubung ke CSAT)

### Added

- **Menu Surveys** (05) untuk membuat survei pelanggan maupun internal, seperti Google Form: 16 jenis pertanyaan (jawaban singkat, paragraf, pilihan ganda, kotak centang, dropdown, ya/tidak, skala linear, rating bintang, NPS 0–10, grid pilihan, email, telepon, angka, tanggal, waktu, teks info), wajib/tidak, opsi "Lainnya", acak opsi, tempel banyak opsi, logika lompat ke pertanyaan berdasarkan jawaban, validasi email/telepon/angka/batas karakter. Template: CSAT layanan, kunjungan teknisi, NPS.
- **Halaman responden `survey.html`** bergaya Typeform: satu pertanyaan per layar dengan animasi, progress bar, keyboard (Enter, huruf A/B/C, Y/T, angka), logo GlobalXtreme. Responden tidak perlu login atau access key.
- **Hidden fields**: data yang ikut lewat link tanpa ditanyakan, misalnya `survey.html?f=ID&cid=12345&wo=WWR-001`. Hanya kunci yang didaftarkan di pengaturan survei yang disimpan.
- **Respons**: filter tanggal, ringkasan (distribusi, rata-rata, top-2-box, bottom-2-box, skor NPS), per responden, tabel, serta **Unduh Excel** (sheet Respons, Ringkasan, Info) dan **Unduh CSV** (UTF-8, bisa langsung dibuka Excel).
- **Terhubung ke CSAT**: survei dengan "Masukkan respons ke laporan CSAT" aktif ikut dihitung di halaman CSAT (skor, distribusi rating, komentar, jumlah respons), Executive overview dan perbandingan week/month/year. Yang dipakai: pertanyaan skor 1–5 (rating 5 bintang atau skala 1–5), komentar, dan identitas (mis. CID dari link). Kartu Responses di halaman CSAT menyebut berapa respons berasal dari Surveys.
- Setiap survei punya tab **"Jawaban - <judul> [id]"** di spreadsheet Survey DB, satu kolom per pertanyaan, sebagai arsip yang mudah diolah.
- Menu Surveys bisa diberikan per user di Role management. Viewer hanya bisa melihat respons dan mengunduh; Dispatcher dan Admin bisa membuat dan mengubah survei.

### Admin

- Tambahkan **apps-script/survey.gs** ke project proxy, update **roles.gs**, jalankan `gxSurveySetup` sekali, lalu Deploy dengan New version. Langkahnya di **SURVEY_SETUP.md**.

## 2026-11-24 b (hotfix IDS: Rendering issue setelah alarm teknisi pertama)

### Fixed

- IDS menampilkan **"Rendering issue: Cannot read properties of undefined (reading 'length')"** begitu alarm teknisi pertama tercatat. Catatan alarm disimpan di tempat yang sama dengan catatan WO, tapi tidak punya daftar aging, sehingga perhitungan aging di board gagal. Perhitungan sekarang aman untuk catatan tanpa aging, dan catatan alarm baru juga membawa daftar aging kosong. Alarm yang sudah tercatat tetap tersimpan.

## 2026-11-24 (IDS: alarm teknisi)

### Added

- **Alarm teknisi** untuk team yang masih punya WO dan masih dalam jam shift-nya, berdasarkan posisi tracker:
  - **Berhenti lama**: tracker diam (dalam radius 150 m) lebih dari **30 menit** di luar lokasi WO dan hub, sementara team tidak sedang Break, jam makan, atau Mass outage.
  - **Kembali ke kantor**: tracker berada di hub (radius 300 m) lebih dari **20 menit**, sisa shift masih minimal **90 menit**, dan hari kerja team sudah dimulai (ada WO yang sudah check-in, atau sudah 60 menit sejak shift mulai).
  - **Terlalu lama di WO**: WO sudah di-check-in lebih dari **durasi rencana + 60 menit** dan belum check-out.
- Pop-up merah berkedip muncul di **semua layar dispatcher** dengan bunyi ring setiap 30 detik. Pop-up menampilkan team, tracker, sejak jam berapa, sisa WO, WO berikutnya, akhir shift, dan link posisi di Google Maps. Pop-up hanya bisa ditutup setelah mengisi **nama agent** dan **hasil konfirmasi**: pilih dari daftar alasan, dan isi catatan kalau memilih "Lainnya". Siapa yang menutup tercatat di change log.
- Alarm yang penyebabnya hilang sebelum ditangani (tracker bergerak lagi, sudah di lokasi WO, sudah check-out, WO habis, atau shift selesai) tertutup sendiri dan dicatat "selesai sendiri".
- Panel **"Alarm teknisi hari ini"** di atas board berisi riwayat semua alarm hari itu: jam, team, jenis, durasi, siapa yang menangani dan alasannya. Bisa dipakai sebagai bahan evaluasi.
- Batas waktu dan radius bisa diubah di Settings → **Technician alarm** (admin), termasuk tombol On/Off.

### Catatan

- Lama berhenti dihitung oleh layar yang terbuka dari posisi tracker. Kalau semua layar IDS ditutup lalu dibuka lagi, hitungan mulai dari saat layar dibuka.
- Alarm adalah indikasi, bukan bukti pelanggaran. Selalu konfirmasi ke team dulu.

## 2026-11-19 c (IDS: pegangan drag, teks WO bisa di-copy)

### Changed

- **Card WO di board dan baris WO di tampilan List sekarang digeser lewat pegangan ⠿.** Pegangan ada di sebelah kiri UID (board) atau nomor urut (list). Bagian lain card kembali seperti teks biasa: bisa di-blok, di-double-click, dan di-copy-paste. Saat digeser, seluruh card tetap terlihat ikut terbawa. Move to tetap tersedia. WO yang sudah dimulai (terkunci) dan layar view-only tidak menampilkan pegangan.

## 2026-11-19 b (IDS: WO tertahan dijelaskan, WO yang kembali ke file masuk lagi)

### Fixed

- **WO open yang tidak masuk plan tanpa penjelasan.** Pencarian menampilkan "Sudah ada di IDS" untuk WO yang memang ada di data tapi tidak ada di team mana pun maupun H+1. Sekarang pencarian menjelaskan alasannya dan menampilkan tombol **Masukkan ke IDS**. Ada dua sebab:
  - WO sudah di-check-out di IDS (pada hari itu atau sebelumnya), lalu dikeluarkan dari plan supaya tidak dikirim ulang, padahal status di data masih Open atau Pending. Contohnya WO yang di-reschedule (Pending) setelah kunjungan.
  - WO sempat tidak ada di file WO yang di-upload, lalu muncul lagi.
- **WO yang kembali ke file WO masuk lagi otomatis.** Sebelumnya WO yang sempat hilang dari file ditahan selama 3 hari. Sekarang WO itu langsung masuk lagi begitu file WO yang lebih baru mencantumkannya, lengkap dengan tanda BARU.

### Added

- **Panel "WO TERTAHAN"** di atas board: jumlah WO yang open di data tapi tidak ada di plan. Klik "Lihat alasannya" untuk melihat alasan per WO, lalu pakai tombol Masukkan ke IDS. WO yang sudah di-check-out dan dimasukkan lagi diperlakukan sebagai kunjungan baru: status teknisi dan jam check-in/check-out direset. WO Pending tetap masuk H+1.

## 2026-11-19 (IDS: tracker mengikuti jumlah team, Working area, tracker otomatis)

### Added

- **Jumlah baris tracker mengikuti team yang bertugas.** Team details (nama dan tracker) menampilkan baris sebanyak team yang bertugas hari ini: angka Available teams, atau jumlah kolom team di plan hari ini kalau lebih banyak. Batasnya 60 team. Pencocokan tracker ke team, auto check-in, dan auto check-out juga berlaku untuk semua team itu, tidak lagi hanya sampai angka Available teams.
- **Working area per team.** Di header setiap team (board dan list) dan di Team details muncul "Working area: Pecatu (4/6 WO, +2 area)". Area ditentukan dari area pelanggan yang paling banyak WO-nya di rute team hari ini. Kata "Kelurahan" dan "Desa" dibuang. Kalau seri, yang dipakai area stop paling awal. Arahkan kursor ke tulisan itu untuk melihat area lainnya.
- **Tracker dipasang otomatis.** Kalau sebuah tracker berhenti (dua posisi berturut-turut) dalam radius Auto check-in dari WO pertama sebuah team yang belum selesai, atau dari WO yang sedang di-check-in team itu, tracker itu otomatis jadi tracker team tersebut. Team lamanya kehilangan tracker itu, dan tracker lama team baru dilepas. Di header team muncul tanda **AUTO**, dan change log mencatat tracker, team, WO, jarak, dan team sebelumnya. Auto check-in langsung jalan dengan tracker yang baru.
- Pemasangan otomatis dilewati kalau ada WO dari dua team dalam radius yang sama, atau kalau tracker team itu sendiri sedang online di WO yang sama.
- **Pilihan manual tetap ada.** Kalau dispatcher mengoreksi tracker yang dipasang otomatis lewat Team details, team itu dan tracker-tracker yang terlibat tidak akan diubah otomatis lagi sampai akhir hari.

### Changed

- Save team details sekarang hanya menyimpan nama atau tracker yang diubah oleh orang tersebut, supaya tracker yang dipasang otomatis tidak tertimpa oleh layar yang membuka Team details lebih lama.
- Identifier tracker yang dipilih menang atas nama device di Traccar yang kebetulan sama dengan nama team.

## 2026-11-18 (Report WO dari data tiket, WGM dari folder WGM, kolom tiket November)

### Changed

- **Work orders by type** (Executive summary dan Trouble tickets) menghitung WCA, WCM, dan WWR dari kolom WO di data tiket. WGM diambil dari folder **WGM** di Drive. File WWR dan WCM yang dipakai IDS tidak lagi dipakai untuk laporan.
- **CIDs with repeat work orders · last 30 days** (Executive summary) dan repeat work orders di Trouble tickets memakai WO dari data tiket, dengan tanggal, kategori, dan problem tiket. WGM dari folder WGM ikut dihitung hanya kalau punya CID. WGM gamas tanpa CID tidak menempel ke pelanggan.
- **IDS tidak berubah.** IDS tetap membaca folder WWR dan WCM.
- Daftar bulan di pemilih periode tidak lagi membaca file WO IDS.

### Fixed

- **Kolom tiket November bergeser.** Export tiket November menambah kolom "Solved by Dispatcher" sebelum kolom WO. Akibatnya untuk data November, kolom WO Number terbaca sebagai WO Created (tanggal), Status sebagai WO Number, dan Total Reports sebagai Status. Ini yang membuat tabel repeat menampilkan tanggal di kolom WO dan WCA terbaca 0. File CSV sekarang ditumpuk berdasarkan **nama kolom**, bukan posisi. Kolom baru dipindah ke paling kanan, jadi semua bulan memakai susunan kolom yang sama.

### Admin

- **apps-script/roles.gs:** folder WGM dikenali, dan menu Executive summary serta Trouble tickets bisa membaca WGM. Supaya user non-admin ikut melihat angka WGM, update file roles di Apps Script lalu Deploy dengan New version.

## 2026-11-17 b (IDS: WO baru yang terlanjur masuk tanpa tanda)

### Added

- **Catch-up sekali jalan.** WO yang sudah ada di plan hari ini tapi WO Created-nya setelah plan dibuat sekarang ikut ditandai BARU, dengan badge "BARU · WO dibuat jam". Ini menangkap WO yang dimasukkan oleh layar yang masih versi lama, misalnya upload jam 12:03. Di panel WO BARU, WO ini dikelompokkan sebagai "Masuk sebelum tanda BARU aktif". WO yang sudah dipindah manual atau sudah check-in tidak ditandai.
- **Change log mencatat nomor WO dan team tujuannya** setiap ada WO baru masuk, contohnya "7 new work orders added to the Bali plan: WWR-… → Team 3, WWR-… → H+1". Satu entri menampilkan maksimal 15 WO.

## 2026-11-17 (IDS: tanda BARU untuk WO dari upload berikutnya)

### Added

- **WO baru ditandai.** WO yang masuk ke plan dari upload file WO setelah plan dibuat (misalnya upload pagi atau selama shift) mendapat badge biru **BARU · upload jam** di card dan di tampilan list, dengan garis biru di sekeliling card. WO yang sudah ada waktu Prepare plan tidak ditandai.
- **Panel "WO BARU" di atas dispatch board.** Isinya semua WO baru yang belum dicek, dikelompokkan per upload (terbaru di atas), lengkap dengan posisi yang dipilih IDS (team, urutan stop, ETA, atau H+1 dan alasannya). Setiap baris punya tombol Lihat (scroll ke card), Move to, dan ✓ Sudah dicek. Ada juga tombol "Tandai semua sudah dicek" dan Sembunyikan/Tampilkan.
- Penempatan tetap otomatis seperti sebelumnya: WO baru disisipkan ke team yang paling cocok, atau ke H+1 kalau tidak muat. Tandanya hanya membantu dispatcher memeriksa.
- Tanda hilang kalau dispatcher klik ✓ Sudah dicek, memindahkan WO secara manual (Move to, drag, atau Defer H+1), atau teknisi sudah check-in. Semua dispatcher boleh menandai sudah dicek, dan setiap klik tercatat di change log dengan nama yang mengklik. Tanda dibagikan ke semua layar.

## 2026-11-16 (PDF download on Trouble tickets, Chat omnichannel, CSAT, Growth & churn retail)

### Added

- **Download PDF** button on Trouble tickets, Chat omnichannel, CSAT and Growth & churn (Retail), in the same A4 style as the Executive summary report: GX header, period, branch, data time and who generated it, KPI boxes, then every panel on the page in the same order.
- Charts are redrawn as vector graphics (line, multi-line, bar, donut, scatter, FRT against threshold); tables keep all rows up to 80, with a note when a list is longer. The week, month and year comparison and the month-on-month table use the same coloured layout as the executive report. CSAT feedback is printed as a table with rating and date.
- Consultant notes (AI) are added on the last page when they have been generated for that page.
- While some panels are still loading the button says "Download PDF · loading" and asks before downloading without them.

### Changed

- gxreport.js now shares one set of layout helpers between the executive report and the page reports. The executive report output is unchanged.

## 2026-11-16 (IDS: no WO waits while a team is idle)

### Added

- **Idle teams take H+1 work automatically.** A team is idle when it has no unfinished work: no job at all (for example a team added after the plan was made) or every job checked out. H+1 work with an internal reason goes to idle teams, highest score first, spread so each idle team gets work before one takes more, added at the end of their route. Other teams do not change. Runs on every screen refresh, for today's and tomorrow's plan, and is logged ("WO from H+1 given to idle team").
- Still held in H+1: **Pending** (rescheduled by dispatch), **customer reschedules**, **no location**, and WO a dispatcher moved to H+1 by hand.
- A team that was completely empty gets its new route in driving order; a team that finished its work gets the new jobs after its last one.

## 2026-11-14 (IDS: work-order rules from the dispatch team, why a WO is missing)

### Changed

- **Work-order rules agreed with the dispatch team** (applied once, automatically, by the first admin screen that opens IDS):
  - **Pending** orders (rescheduled by dispatch) are always included and always start in **H+1** with the reason "Pending · rescheduled". Re-plan keeps them in H+1; a dispatcher moves them into a team by hand.
  - **Blocked accounts: Intracity only.** The setting now has three values: none, Intracity only (default), all.
  - **Max age 14 days** (was 7).
  - **In Progress** orders included and not locked (as before).

### Added

- **Why is this WO not in IDS?** Searching a CID, User ID or WO number that is not on the board explains why, from the same rules the board uses: not in the last WO file (with its upload time), closed, cancelled in IDS, other branch, Termination, Blocked non-Intracity, too old, In Progress setting off, or the customer is not on the map (status the map does not load, or no or invalid coordinates, looked up in the customer data).
- **Masukkan ke IDS:** adds such a WO by hand. It skips the filters until it is closed in the data, is shared with every screen, logged, and can be taken out again ("Keluarkan" in the search result). A customer off the map with coordinates is planned normally; without coordinates it joins H+1 with no location ("No location", a fixed 30-minute drive is used for its ETA, no map pin).
- **WO data age** under the search box: when the last WO file was uploaded, in amber after 2 hours.
- Cards show "Pending · rescheduled", "No location" and "Added by hand".

## 2026-11-13 (IDS: follow-up alert after an automatic check-in)

### Added

- **Follow-up alert.** When a team's tracker checks it in automatically at WO A, every dispatcher and admin screen of that branch shows a flashing pop-up with a bell ring: the team checked in at WO A, follow up the customer of WO B with an arrival window of ETA to ETA + 2 h. The ring repeats every 30 seconds while the alert is open.
  - WO B is the team's next job that is not started and whose customer is not Confirmed yet. Without one, the pop-up only informs and closes with OK.
  - The alert closes only after typing the agent who takes the follow-up (names are remembered per browser), and then closes on every screen. The agent shows on WO B as "Follow-up: <agent> hh:mm" and in the change log.
  - Manual check-ins do not raise the alert. Viewer screens (TV) never show it. If WO B is confirmed, started or cancelled before anyone answers, the alert disappears by itself.
  - Browsers play sound only after the page was clicked once: click anywhere on the dashboard after opening it.
- **DotAI ETA API uses the same window** as the alert: ETA to ETA + 2 h, rounded up to 5 minutes, never starting before now (was ETA − 1 h to ETA + 1 h). Needs a new Apps Script deployment.

## 2026-11-12 (IDS: In Progress orders movable, mass outage title)

### Changed

- **"In Progress" in the source data no longer locks a card.** Only the technician status (On the way, Checked in, Checked out, by hand or from the tracker) locks a card and moves it to the top. A WO that is In Progress in the data but Not started on the board can be moved (Move to, arrows, drag), cancelled, auto checked in, and its ETA is planned like any other job. The "In progress" chip stays on the card as information.
- **Mass outage form:** the first box is now the **Gamas title** (as in the WO / ticket, up to 100 characters), the second the optional location. Text typed in the wrong box is put in the right one (a title in the location box becomes the title; coordinates in the title box become the location).

## 2026-11-12 (IDS: started cards move to the top again)

### Fixed

- A card set to On the way, Checked in or Checked out (by hand, or automatically from the tracker) moves to the top of its team again, in the order the work really happened: checked out by time, then checked in / In Progress, then on the way. Only those cards move; every other card keeps the dispatcher's order and its team. This had stopped on 2026-11-10, when check-out stopped moving work between teams.

## 2026-11-11 (IDS: team details and planning setup saved apart)

### Changed

- **Teams & crew / Settings is split in two, each with its own Save.**
  - **1 · Team details** (name, tracker): Save team details. Never changes an ETA, a team or the order of the schedule.
  - **2 · Planning setup** (number of teams, hub, shift; for admins also every planning setting): Save planning setup. Changes ETA times and how the next Re-plan builds teams, never moves or reorders a WO.
- **Planning setup is admin-only by default.** New admin switch under Settings > Access: "Dispatchers may change the planning setup". Off: dispatchers see it read-only, cannot change a team's hub on the board, and the proxy keeps only names and trackers from a dispatcher's save (`apps-script/roles.gs`, needs a new Apps Script deployment).
- **Re-plan is the only button that rebuilds the schedule** and always asks twice: "Re-plan (rebuild schedule)" then "Click again: rebuild the whole schedule (teams and order change)".
- **A WO waiting in H+1 can always be moved by hand**, also when it is In Progress in the data or the team had started it (Move to, arrows, drag). Once in a team, a started job stays fixed as before.

## 2026-11-10 (IDS: the schedule only changes on Re-plan)

### Changed

- **Save in Settings / Teams & crew never re-plans.** Team names, trackers, hubs, shifts, the number of teams and planning settings are saved and the schedule stays exactly as arranged. The two-click "save and re-plan" is gone. New settings apply to work orders added from now on, and to the whole board only when someone presses Re-plan.
- More available teams adds empty team columns that take new work orders. Fewer teams is refused while a removed team still has work (move its WO first).
- **Check-out, cancel and restore keep every job in its team and order.** Jobs that run past the shift end are no longer moved to another team or H+1 by themselves (the board shows the overtime). Time freed by an early check-out is used for extra work from H+1, added at the end of a route.
- **New work orders are always added at the end of a route**, urgent VIP (Wiredown / Power) included; a dispatcher drags an urgent one forward when needed.

## 2026-11-10 (DotAI ETA API)

### Added

- **ETA API for DotAI** (`apps-script/roles.gs`, `GET ?action=eta&key=<GX_DOTAI_KEY>&cid=|uid=|wo=`). Answers today's WO status, a 2-hour arrival window, the technician status as a sentence, a suggested reply, and `handoff` when DotAI should pass the chat to a dispatcher (ETA passed, reschedule requested, or data older than 30 minutes). Never answers technician name, phone or position. See `DOTAI_ETA_API.md`.
- IDS board and arrivals TV send an ETA snapshot of today's plan to the proxy (`action: 'eta'`) when it changes and every 5 minutes.
- New Script Property `GX_DOTAI_KEY` (set by hand).

## 2026-11-07 (IDS: Cancelled WO)

### Added

- IDS customer status **Cancelled**, beside Not contacted, Confirmed, No answer and Asks to reschedule. For WO that no longer need a visit, for example when the customer's internet comes back on by itself.
  - A cancelled WO is removed from the plan as if it did not exist: no team, no H+1, no map pin, no ETA, not on the arrivals board.
  - The plan is recalculated at once (same as after a check-out): later ETAs of that team move up, and teams with time left take more work from H+1.
  - Allowed while the job is Not contacted / planned or the team is On the way. Not allowed once Checked in, Checked out or In Progress in the data.
  - The dispatcher confirms before cancelling. The change log records who cancelled which WO and from which team.
  - Shared: every screen sees the cancel. It stays cancelled on later days and through Prepare plan / Re-plan / Rebalance, until the WO is closed in the source data (then it disappears for good).
- **Cancelled WO** list under the dispatch board (collapsed): UID, CID, name, WO, who cancelled and when, with **Restore** to put a WO cancelled by mistake back into the plan.

## 2026-11-04 (Executive overview PDF)

### Added

- **Download PDF** on the Executive overview (button beside the period and branch filters). Builds an A4 portrait report from the figures already on screen, for the selected period and branch; nothing is re-queried.
  - Cover block: period, branch, data sync time, generated time and user, and the six headline KPIs.
  - Sections in dashboard order: Customer Service demand (ticket flow, CTSO, work orders, inquiry vs complaint, top 5 lists, entry channel), week / month / year comparison, repeat work orders (top 25 CIDs), customer voice (CSAT, rating distribution, 10 positive and 10 complaint comments), retail growth and churn (KPIs, churn-risk line, MoM / YoY table, by area), retail products and revenue (packages, billing pattern, priority, ARPU chart and table, blocked vs collected), and the AI consultant notes when they have been generated.
  - Vector text and charts, running header and "Page x of y" footer, marked internal and confidential. File name: `GX-CX-Executive-Overview_<period>_<branch>_<yyyymmdd-hhmm>.pdf`.
  - If retail figures are still loading, the button says so and asks before downloading without them.
- `gxreport.js`: the report layout. jsPDF 4.2.1 and jsPDF-AutoTable 5.0.9 load from jsDelivr (unpkg as fallback) only when the button is pressed.
- `fonts/`: renamed subsets of IBM Plex Sans and Mono (SIL OFL) embedded in the PDF. Without them the report falls back to Helvetica.

### Fixed

- Executive overview: the "Week, month and year comparison" card stayed on *loading* unless Trouble tickets or CSAT had been opened first. The overview now loads its own trend data.

## 2026-10-30 (customer search, arrivals board)

### Added

- **Find a customer** on the Dispatch board (WWR and WCM): type a CID, user ID, WO number, name or area (2 characters or more). Up to 12 matches, exact CID / user ID / WO first, each with:
  - where it is today: team, stop number and ETA, or "Deferred to H+1" with the reason, or not in today's plan;
  - job type, tier, urgency and customer confirmation;
  - technician status in words: On site (checked in hh:mm, done about hh:mm), On the way, Scheduled (ETA in …), Scheduled · late (ETA passed, no check-in), Waiting · team break / mass outage, Checked out (in … · out …), plus the WO note;
  - **Show on board** scrolls the board or list to the job and outlines it for a few seconds (also in H+1); **Locate** shows it on the map. Enter opens the first match; Esc clears.
  - A customer with no open WO of this type gets a clear "no open … work order" line (it may be on the other IDS board).
- **Arrivals board** for each IDS: new menu items **WWR · arrivals board** and **WCM · arrivals board** under IDS dispatch. Like an airport arrivals board, for a TV or for anyone who follows the field work:
  - one row per WO in today's shared plan: user ID / CID, WO and job, team (colour) and stop, **ETA** (arrival time once checked in), **technician track** (status + time), priority colour, area. The next arrival is marked **NEXT**.
  - KPIs: on site now, on the way, next arrival, done today, waiting (with how many are past their ETA and deferred to H+1).
  - Sort (ETA earliest / status then ETA / team route order) and filters for team, status and area.
  - **Pages turn by themselves**, every 15 seconds by default; the time (5–300 s) and the rows per page (fit screen, 10, 15, 20, 25) are set on the board, with pause / resume and page buttons. These settings are kept on that screen only.
  - **TV mode** puts the board full screen. Header with branch, live clock and LIVE marker.
  - Read only: the board never changes the shared plan. It follows the dispatchers' changes within about 10 seconds and reloads the work-order data when the plan holds newer work orders (and every 15 minutes).
  - Comes with the IDS menu itself: whoever may open IDS · WWR (or WCM) also sees its arrivals board, viewers included. No change in Role management or the Apps Script proxy.
- `index.html`: IDS module version bumped so browsers load the new planner.


## 2026-10-30 (mass outage location, map, automatic arrival and leaving)

### Added

- **Mass outage location.** The Mass outage form has a **Location** field: paste latitude, longitude from Google Maps (for example `-8.6638, 115.1673`, or a maps link with `@lat,lng` / `q=lat,lng`). Only points in Indonesia are accepted. It can also be added, changed or removed later on the outage card.
- **On the IDS map:** a red **!** marker ringed in the team colour, with a dashed circle for the outage area. The tooltip shows team, note, time range and status (on the way · arrives about 11:41 / handling since 11:45 · until 17:45 / should be there, no arrival yet / done). The live technician trackers on the same map show where the team in charge is. **Locate** on the card moves the map to the outage. The card also shows how far the team's tracker is from it.
- **Drive times to and from the outage are counted.** The team drives from the WO it finishes first (else the last WO it checked in at, else its hub); handling starts on arrival and lasts the handling time; the next WO's ETA is the outage end plus the drive **from the outage** to that WO. Without a location, nothing changes from before.
- **Automatic arrival and leaving** (Settings → Outage area, **300 m** by default, wider than a WO because an outage is a cable route / ODP / poles):
  - **Arrived**: the team's tracker is parked inside the area, after the WO it had to finish.
  - **Left**: two positions in a row outside the area, driving (or moving away in slow traffic), at least the Auto check-out minimum time after arrival. The leaving time is worked back from the first position outside. GPS jumps are ignored.
  - **Back on site**: parked inside the area again within the Back on site time: leaving undone, "Back at the outage since …" on the card. Not when the team has checked in at a WO since.
  - **Arrived** and **Left** are also hh:mm boxes on the card for the dispatcher (AUTO mark when set by the tracker). End now still ends the outage by hand.
- `index.html`: IDS and map module versions bumped so browsers load the new files.


## 2026-10-30 (mass outage handling)

### Added

- **Mass outage** button on every team, next to Break and Problem (board and list). A dispatcher sends the team to a mass outage (gangguan massal): called-at time (default now), handling time (default **6 h**, Settings → Mass outage, 0.5 to 12 h) and an optional area / ODP / ticket note (60 characters).
  - **A team on site finishes its WO first.** When the team is checked in at a WO (not checked out), the outage starts at that WO's check-out, or at its projected finish (with breaks inside it, never before now) until then. The card says "goes after finishing WWR-… (about 14:00)".
  - **A team on the way leaves its trip.** Jobs the team was driving to go back to Not started.
  - **The route shows a red striped MASS OUTAGE HANDLING card** (board) or row (list) after the job on site, with the note, time range, status ("handling now · until 20:00"), who sent the team, and the handling time, which can be changed on the card. **End now** ends it early; **Cancel** removes it before it starts. The team header shows Cancel / End mass outage.
  - **ETAs follow the existing formula:** every job not started yet comes after the outage: outage end + drive, then work time, breaks and the next drives as before. The planned lunch inside the outage is not added again. Nothing is reassigned by itself; the card counts the WO that now start after the team's last-start time and offers **Defer them to H+1** (internal reason, aging +200 tomorrow). A check-out of the team later recalculates the plan as usual.
  - Shared with every screen and recorded in the change log. One mass outage per team at a time.
- The drive after an outage is counted from the team's previous stop (the outage location is not on the map).
- `index.html`: IDS module version bumped so browsers load the new planner.


## 2026-10-30 (keep last night's plan)

### Fixed

- **Morning asked for a re-plan of a plan made the evening before.** When dispatchers arranged tomorrow's work on that day's board (without pressing Prepare plan first), the plan stayed dated that day. The next morning the board only offered Make today's plan, which built the routes again from scratch, so the order sent to the field changed.

### Added

- **"Yes: keep this plan for today (same order)"** on the morning card when the last plan is from an earlier day. The plan becomes today's plan with the same teams and the same order, no re-plan:
  - work orders checked out on that day are taken out (and not brought back while the data still lists them as open);
  - jobs started or checked in on that day but not finished get aging +200 (they slipped a day); jobs nobody touched keep their score;
  - customer confirmations, notes and hand moves stay; technician statuses, check-in/out times and breaks of that day are cleared;
  - closed work orders drop out and new ones join the end of a fitting route, as on any morning.
- **"No: make a new plan for today"** needs two clicks now (red "Click again: make a new plan (order will change)"), so the order sent to the field is not replaced by accident.
- **Evening reminder:** from 30 minutes before the last shift end, the Plan row shows "Planning tomorrow? Press Prepare plan first: this board is today's plan."
- Plans carry the planner version that made them (`2026-10-30a`), to tell from the shared plan which screens are up to date.
- `index.html`: IDS module version bumped so browsers load the new planner.


## 2026-10-29 (back on site, GPS jumps)

### Added

- **Back on site** (Settings → Back on site, 60 min by default): a WO checked out automatically goes back to **Checked in** when the technician is back and parked at the same WO within that time: two positions in a row inside the check-out radius (150 m), or one inside the check-in radius (50 m). The check-in time stays. The card warns "Back on site since 12:40 after leaving 12:27 (tracker 30 m away): check for a problem", and the change log records it. Once the technician really leaves, the job is checked out again by the usual rule with the new leaving time, and the card keeps "Left at 12:27, came back 12:40, then finished".
  - Not undone when the team has already checked in at another WO since (it moved on and only drove past), after a dispatcher set the status by hand (the dispatcher has taken over), or more than 3 times for one WO in a day.

### Changed

- **Automatic check-out needs two positions in a row outside the radius.** One stray GPS position never checks a job out. The leaving time is still taken from the first position outside, so the recorded time is not delayed.
- **GPS jumps are ignored** by automatic check-in, check-out and back on site: a position more than 300 m from the last good one at an implied speed above 130 km/h. Two jumpy positions that agree with each other count as a real move.
- `index.html`: IDS module version bumped so browsers load the new planner.


## 2026-10-29 (check-in/out times, breaks, notes, map list, automatic check-out)

### Added

- **Check-in and check-out as separate times.** A job shows when the technician arrived (check-in) and when he left (check-out), each in its own hh:mm box. The list has its own **Check-in** and **Check-out** columns; a board card shows both boxes. The check-in time stays after the check-out, and the card shows the time on site ("73 min on site"). A check-out without a check-in time is flagged "Check-in time missing". Rules: not later than now, not before the shift start, check-out not before check-in. Viewers see both times.
- **Breaks with a start time.** **Break** on a team now asks for the start time (prefilled with now); the break lasts the break length (Settings → Breaks, 60 min by default) from that start, and the box shows when the team is back. The break appears in the team's route as a striped **BREAK** card (board) or row (list) between the jobs before and after it, with "resting now · back 12:10" or "starts in 5 min". **End break** ends it early; a break set for later can be cancelled before it starts. Overlapping breaks are refused. ETAs after the break move back by its length.
- **Note on every work order.** **+ Note** on a card or list row; up to 140 characters, so it is always shown in full (about four lines on a card, under the customer in the list). Shared with every screen (dispatchers and viewers) with who wrote it and when; click the note to change it, empty it to remove it. A note stays with the WO until the WO is closed.
- **Automatic check-out** (Settings → Auto check-out), following the geofence-exit approach of field-service tools: a checked-in WO is checked out when its team's tracker (position at most 10 min old) is more than **150 m** away and driving (**10 km/h** or faster, or two positions in a row moving away, for slow traffic), at least **10 min** after the check-in. The exit radius is three times the 50 m check-in radius, so GPS drift while working never checks a job out. The check-out time is when the technician left: the first position outside minus the drive at the measured speed, or halfway from the last position on site when the speed says nothing. Marked AUTO with the tracker, distance and speed. Setting the job back to Checked in (technician returned) switches it off for that WO for the day. 0 m = off.

### Changed

- **Map list:** the row of team chips under the map is now one **Teams on map** button (colour dots, "4 of 4 · H+1, live technicians"). It opens a compact list of teams with job counts, All teams / No teams, H+1 jobs and Live technicians in one place, and folds away again (remembered per screen).
- **List layout** made narrower to fit the new columns: ETA and drive show on two lines, job type and hours on two lines, slightly tighter cells. The table fits 1366 px screens and wider without side scrolling.

### Fixed

- **Breaks inside a job with real times.** A break or problem that fell inside a job that was checked in or out was not counted again from the real times: the job kept its old finish, the jobs after it ignored the break, and a checked-out card could show "ETA +60 min: break". The timeline now recounts breaks from the real check-in and check-out times.

- `index.html`: IDS module version bumped so browsers load the new planner.


## 2026-10-29 (plan prepared the evening before)

### Fixed

- **IDS re-planned itself every morning.** A plan belonged to the calendar day the screen was opened. A plan made in the evening was dated that evening, so the first screen opened after midnight treated it as yesterday's plan: it threw the plan away and planned again from scratch. On top of that, every job in it got aging +200 (as if it had not been done the day before) and customer confirmations, statuses and check-in/out times were cleared. The order sent to the field the night before was lost.

### Changed

- **A plan now belongs to the working day it is made for.** A new day never replaces a plan by itself. The board changes only on Re-plan automatically, Rebalance now, a planning-setting Save, or the new Prepare plan button.
- **Prepare plan for [date]** (Plan row, dispatchers and admins; date defaults to tomorrow, can be set later, e.g. Monday after a day off). Two clicks: the button turns red, "Click again: close today, plan …".
  - Closes today's plan: jobs not done carry over with aging (internal reason), today's statuses, check-in/out times and customer confirmations are cleared. This is the same day-end step as before, now at the moment the dispatcher chooses.
  - Makes the plan for that day. Work orders checked out today are left out, even when the data still lists them as open.
  - Customer confirmations and hand moves made on the prepared plan in the evening are kept the next morning.
  - New work orders uploaded later are added at the end of a fitting team's route or to H+1, as during the day; the existing order is not changed.
- **A plan prepared ahead** shows its own date on the Plan row with "Prepared ahead · kept as it is until Re-plan". Technician statuses, check-out times, breaks and problems can be entered from its own day.
- **No plan prepared for today** (the last plan is from an earlier day): the board shows a note and **Make today's plan** instead of planning by itself. Viewers see the note until a dispatcher makes the plan. The very first plan of a branch is still made by itself.
- `index.html`: IDS module version bumped so browsers load the new planner.

**Recommended evening routine:** upload the work-order data first, then press Prepare plan, then follow up customers and adjust the board.

## 2026-10-27 (list layout)

### Added

- **Dispatch board · List layout:** a Google-Drive-style switch above the board (☰ list / ▦ board) chooses between the kanban board and a list. The choice is remembered per screen; the board stays the default.
- **The list** is one table with a section per team and an H+1 section (can be hidden) at the end.
  - Each team header shows its name (editable), jobs, work, drive, km, finish, hub, shift, tracker and Break / Problem.
  - Each job is a row: route number, WO, UID · CID, customer, area and problem with the card notes (ETA warnings, lunch, nearby, check-in/out), job type and work time, urgency colour, tier and score, ETA, drive, customer status, technician status with the check-out box, ↑ ↓, Move to and Locate.
  - Rows can be dragged to another position or onto another team's header. The nearby suggestion with **Move next** shows in the row.
  - Viewers get the same list read only.

## 2026-10-27 (map marks, editable job types)

### Changed

- **IDS map:** the status rings of the previous update are removed (too heavy on the map), together with the *Map ring* legend. Job boxes now change only in two cases:
  - **Checked out:** grey box at 20 % opacity with a green ✓, drawn under the other jobs.
  - **Visited, customer asks to reschedule:** a job checked in or checked out whose customer asks to reschedule turns yellow with a ↻ mark. Such a job stays in its route; it is not moved to H+1.
  - Both are explained on the *Legend* row. The tooltip of every box shows the technician status and the customer answer.
  - H+1 points are back to the orange ring for every reason.

### Added

- **Settings → Job types:** the fixed *Duration* row is replaced by an editable list, separate for IDS WWR and IDS WCM.
  - Each type has a name, work time (min), priority level (Critical +500, High +400, Medium +300, Low +100 to the job score; Critical and High VIP are worked first) and the words that recognise it in the WO category or problem text.
  - Types can be added (**+ Add job type**), removed and moved up or down. The first type whose words match is used.
  - *Other (no word matched)* is always last, and its work time and priority can be changed.
  - Starts from the current types, with any work times saved earlier. Saving a change re-plans the board, like other planning settings.

## 2026-10-27 (status rings on the map)

### Added

- **IDS map · status ring:** a job's numbered box gets a white gap and a thick coloured ring by its status, so the map shows at a glance where each job stands. The team colour stays inside.

  | Ring | Status |
  |---|---|
  | Green + ✓ | Checked out |
  | Amber | Checked in, or In Progress in the data |
  | Blue | On the way |
  | Red | Customer asks to reschedule |
  | Purple | Customer did not answer |
  | Black | Customer confirmed |
  | None (thin dark border) | Not started, not contacted |

  The technician status wins over the customer answer.
- H+1 points deferred at the customer's request get a thick red ring; internal deferrals keep the orange ring.
- The status also appears in the tooltip of each box. A **Map ring** legend row is shown on the board.

## 2026-10-26 (trackers per team, automatic check-in)

### Added

- **Tracker per team** (Teams & crew):
  - The *App ID* box is now **Tracker**: a list of the live Traccar devices ("Tracker A (68095456) · online"), or "No tracker". A tracker picked for two teams is marked. When tracking is not live, the identifier can still be typed.
  - Assigning trackers or naming teams (e.g. "Jenius Zega") does not re-plan.
  - Each team column shows its tracker and state ("tracker Tracker A · online 2 min ago" or "no tracker").
  - On the IDS map a team's tracker is filled with the team colour and carries the team name as a tag, matching its route line and job numbers. Hiding a team on the map hides its tracker too.
- **Automatic check-in** (Settings → Auto check-in, default 50 m):
  - When a team's tracker is within the radius of a job of that team's route that is *Not started* or *On the way*, the job becomes **Checked in** at the tracker's fix time.
  - The tracker must be parked: 5 km/h or slower, or two positions in a row inside the radius. A drive-by does not count.
  - Positions older than 10 minutes are ignored, and simulated (demo) technicians never check in.
  - The card shows "Checked in 10:39 · automatic, tracker Tracker A 30 m away". The change log records it.
  - A dispatcher can always change the status. When a job is set back by hand, it is not checked in automatically again that day.
- The check-in time (automatic, or set by hand with *Checked in*) is now used for the ETA: the job ends at check-in + its work time, or later if it is still running.

## 2026-10-26 (viewer role)

### Added

- **Role management · Viewer:** a read-only role.
  - On IDS pages a viewer sees the map and the board (ETAs, card colours, customer and technician status, check-out times, nearby labels), with a **View only** badge. It follows every change of the dispatchers within about 10 seconds.
  - No drag, Move to, ↑↓, status or confirmation selects, check-out box, Break/Problem, team-name editing, hub selects, Re-plan, Tidy, Rebalance, Teams & crew or Settings.
  - A viewer screen never builds or changes a plan. Without a plan for today it shows "No plan for today yet".
  - The proxy refuses plan, tracking and AI changes from a viewer key.
  - Role management counts viewers separately; the header shows "Name · Viewer".
- Needs the new `apps-script/roles.gs` (paste and deploy a new version).

## 2026-10-26 (no surprise re-plans)

### Changed

- **The IDS board is re-planned only when someone chooses it.** A dispatcher's schedule no longer changes by itself. Re-plans happen only on:
  - **Save** in Settings / Teams & crew, when a planning setting changed;
  - **Re-plan automatically**;
  - **Rebalance now**;
  - the first plan of a new day.
- **Save** re-plans only when a planning setting changed (teams, hubs, shifts, durations, SLA, …). Saving team names or app IDs keeps the board as it is.
  - When the plan has manual changes, the first click shows "These settings re-plan the board and replace N manual changes", and the button turns red: **Click again: save and re-plan**.
  - The change log records who re-planned.
- **12:00 rebalance** is now an offer on the board (**Rebalance now** / **Keep current plan**), never automatic.
- **Check-out** no longer re-runs the whole plan. The order of every route is kept. Only jobs that can no longer start in time move to another team (at the end) or to H+1, and a team that finishes early takes work from H+1 at the end of its route.
- **Road drive times** arriving after the plan was made update the ETAs only. A brand-new plan that nobody has touched yet (first 3 minutes) is still re-run with them.

### Fixed

- Opening Settings without changing anything no longer shows "Unsaved changes" (the hub list of the branch counted as a change). Drafts kept by the previous version are dropped once.

## 2026-10-25 (save settings)

### Added

- **IDS settings · Save:** a **Save** button at the top and the bottom of Settings (admins) and Teams & crew (dispatchers). It replaces "Apply and re-plan"; Cancel is now **Discard changes** / **Close**.
- Typed changes are kept in the browser until they are saved or discarded. Closing the panel, the tab or the dashboard no longer loses them. On return an **Unsaved settings changes · Save · Discard** bar appears next to the Settings button.
- After saving, the status reads **Settings saved for everyone · hh:mm** once the shared plan has them. It shows why if they could not be shared (offline, proxy not updated).

### Fixed

- Saving sends only the fields changed in the panel, on top of the latest shared settings, so an admin save no longer undoes a dispatcher's team or crew change made meanwhile (and the other way round).
- Shared settings are compared in one canonical form (defaults filled in, keys sorted). A setting added in a newer version, or a different key order, no longer counts as a change, so screens no longer re-send the settings when they open.

## 2026-10-25 (nearby first, card colours)

### Added

- **IDS · Nearby first** (Settings → Nearby):
  - After each job, a job not yet started within **500 m** (`nearM`) is done next, so the technician does not drive away and come back.
  - Safeguards: no job may miss its SLA because of it, urgent VIP (Wiredown / Power) are never delayed, every job that fitted the working day still fits, and a job with a higher score waits at most **60 min** more (`nearDelay`).
  - The card says "Nearby: 268 m from the previous stop". The team line shows what it saves, for example "nearby first saves 29 min · 9.8 km".
  - Applied on every automatic plan, re-plan, 12:00 rebalance, check-out recalculation and Tidy route. Set 0 m to switch it off.
- **Suggestions for plans changed by hand:**
  - Nothing is reordered automatically. The card of a nearby job asks "WWR… is 268 m away. Do this job right after it?", with the delay it causes to a higher-priority job, and a **Move next** button.
  - Suggestions keep the SLA and urgent-VIP safeguards, but not the 60 min limit: the dispatcher decides.
- **Card colours by urgency** (legend on the board):

  | Colour | Label | Meaning |
  |---|---|---|
  | Red | Act now | SLA breached, will miss its SLA on this route, or urgent VIP |
  | Orange | Due soon | SLA due within the near-breach hours (default 3 h) |
  | Yellow | Due today | SLA due before the end of today's working hours |
  | Green | Due tomorrow | SLA due during the next working day |
  | Blue | Safe · negotiable | SLA due later: can be rescheduled with the customer |

  Checked-out jobs are grey.

## 2026-10-25 (check-out time)

### Added

- **IDS · Check-out time:** setting a job to *Checked out* shows a **Check-out** box (hh:mm, prefilled with the current time) for the dispatcher to type the real time. It must lie between the team's shift start and now.
- Every check-out change recalculates the plan at once, not only at the 12:00 rebalance:
  - The job shows its actual finish ("Checked out 11:30, 26 min later than projected"). The ETAs after it, the team's working time and its finish move with it.
  - Plans without manual changes are re-run in full (like the 12:00 rebalance; started and checked-out jobs stay with their team).
  - Plans with manual changes keep each team's order. Jobs that no longer fit move to another team or H+1. A team that finishes earlier takes more work from H+1 (internal reason only; jobs deferred by hand or at the customer's request stay).
  - The change log says what moved, for example "Team 1 +1, H+1 −1".
- A job *Checked in* (or In Progress) that runs past its projected finish now pushes the next ETAs back automatically; a job *On the way* cannot arrive before now. The card shows "Still working: … min past the projected finish".
- Started jobs are ordered as they really happened: checked out (by check-out time), then the job in progress, then the one the team is driving to.
- The check-out time is part of the shared plan and resets at the start of the next day. Changing the status away from Checked out removes the time.

## 2026-10-25 (work orders for dispatchers)

### Fixed

- **WWR / WCM work orders missing on IDS:** dispatchers read work orders from the old Google Sheet while admins read the Drive CSV files. The two screens disagreed, and the shared plan dropped work orders the sheet did not have, for everyone. Dispatchers now read the same Drive CSV files (work orders and customers) through the Apps Script proxy, without Google sign-in. Needs the new `apps-script/roles.gs` (see ROLE_SETUP.md, step 4: authorize Drive access).
- Work orders removed by that mismatch come back automatically the first time an updated screen opens IDS (one-time repair of the shared plan).
- A screen that cannot read the work-order files (proxy not updated, Drive error) no longer plans from partial data: the IDS board is hidden with the reason, and the shared plan is left unchanged.

### Changed

- The proxy gives each user only the CSV data sets their menus need (IDS and Customer map: customers and work orders).

## 2026-10-24 (map toggles)

### Added

- **IDS map · Show on map:** a checkbox per team (route, jobs and its live technician), All / None, H+1 rings and Live technicians. Remembered per screen; does not change the shared plan.
- Live technicians are linked to a team when the crew **App ID** equals the Traccar device identifier (or the device name equals the team name); the marker label shows the team.
- **Tracking setup · Shared with every user:** shows whether the Traccar connection is shared, why not, and a **Share this connection with everyone** button.

### Fixed

- Sharing the Traccar connection no longer fails silently: admins see the reason on the IDS Technicians line and on Tracking setup; dispatchers see why tracking is unavailable.
- Route lines of teams that leave from GX GWK or GX Gatsu were never drawn (looked up with the default hub).

## 2026-10-24 (tracking for everyone)

### Fixed

- **Technician tracking was set per browser:** the Traccar connection lived only in the admin's browser, so dispatchers saw simulated (demo) technicians. The connection an admin saves on Tracking setup is now kept on the Apps Script proxy and used by every screen with Customer map or IDS. An admin browser that already has a live connection shares it automatically the first time it opens the dashboard.
- Non-admins never see simulated technicians: without a shared live server they see none, with a note.
- IDS map shows a **Technicians** line: live from Traccar (online count), demo, or not set up.

## 2026-10-24 (roles)

### Added

- **Shared IDS plan:** one plan for everyone, kept by the Apps Script proxy (`apps-script/roles.gs`). Board, H+1, team names, crew, confirmations, statuses, breaks and settings are shared; every open screen picks up changes within about 10 seconds. Simultaneous changes are checked per part (settings, branch plan, each work order): the first is kept, card moves of the second are re-applied automatically, other overlapping changes are shown with a note. A screen with older work-order data reloads it before changing the plan. The change log shows who did what.
- **Role management** (new page, admins only): create users with their own access key, role Admin or Dispatcher, and the menus they may open. Disable, new key and remove take effect at once. Needs the Apps Script update in `ROLE_SETUP.md` (`apps-script/roles.gs`); until then every key works as before (owner = Admin).
- The proxy answers only the sheet tabs a user's menus need; AI notes are for admins only.
- Header shows who is signed in, with **Log out**.

### Changed

- **Dispatchers on IDS pages** see the map and the dispatch board only. The settings button becomes **Teams & crew**: number of available teams and the crew (team name, hub, shift, app ID). Other planner settings, KPI tiles, the cell table, the change log and AI notes stay with admins. Dispatchers read the sheet through the proxy (no Google sign-in).
- **Crew**: team names are editable in the crew setup (and still on the board).
- **Defer to H+1**: the column is now first and stays in view while the board scrolls; the board scrolls by itself while a card is dragged near its edge; a search box finds a deferred job by WO, CID, UID or name; **Move to** offers each team's *next stop* (right after jobs already started) or *last stop*.

### Fixed

- The planned lunch showed as "Break … · undefined" on every team; it now reads "Lunch 12:00–13:00 · 60 min · planned".

## 2026-10-24

### Changed

- **Official Bali hubs built in (`gxdispatch.js`):** GX HQ · Jl. Raya Kerobokan (-8.663833, 115.167354, default), GX GWK (-8.808184, 115.163520) and GX Gatsu (-8.634803, 115.249862). Every browser now starts from these hubs. One-time update: a Bali hub list saved earlier in a browser is replaced by these three, and team hub assignments are cleared because hub numbers changed (shifts, names and app IDs stay). Hubs added after the update are kept. Malang is unchanged.
- **IDS hubs (`gxdispatch.js`)**
  - Every team departs from and returns to the default hub (the first one: GlobalXtreme HQ Jl. Raya Kerobokan) unless another hub is assigned to it in Settings → Crew or on the board. There is no automatic hub switching.
  - Busy cells that hold an urgent VIP get the team that reaches them soonest. The other busy cells are matched to teams across the board, shortest drive from each team's own hub first, so hub teams serve the cells near their hub.
  - Teams needed per cell is estimated from the nearest hub that has teams assigned.
  - Removing a hub moves its teams back to the default hub and keeps the other assignments correct. The default hub cannot be removed.
  - Settings: "Bases" renamed "Hubs"; the default hub is labelled.

## 2026-10-23

### Changed

- **IDS planner (`gxdispatch.js`)**
  - A cell with more than 3 open WO (setting `gridMin`), or any urgent VIP, gets its own anchor team. Busy cells are staffed in order of their total job score.
  - 10% of the teams (setting `floatPct`) are kept as floaters for isolated WO. A team sent to a quiet cell only for an urgent VIP becomes a floater afterwards.
  - Anchor teams with hours left take WO from the 8 neighbouring cells only.
  - Every team with hours left picks up WO on the way back to its base: closer to base, at most 30 min extra drive per stop (`homeDetour`).
  - Working-hours rule per team shift: each team has its own shift start and end (Crew settings; default 09:00–17:00). A WO may start up to 60 min before that team's shift end (`lastBefore`) and may finish after it. The planned lunch moves with the shift.
  - Route order: started jobs, urgent VIP (Wiredown, Power), then highest score first (ties: nearest stop), non-urgent VIP after the existing work, then customers who did not answer, then way-back jobs.
  - Job score adds an SLA-overdue booster: +300 once breached, +200 per working day past the SLA.
  - Drive times by car: OSRM route or straight line at 35 km/h, times a traffic factor per zone (tourist centre ×2.0, dense ×1.7, medium ×1.4, open land ×1.2; zones from customer density per cell).
  - Planned lunch of 60 min, 3 h after shift start (12:00 for the 09:00 shift), is taken out of every team day and shown in ETAs.
  - Fixed: reducing the number of teams no longer piles started jobs onto the last team; jobs that can no longer start in time go to H+1.
- **Tracking (`gxtrack.js`):** Test connection works with Traccar tokens (`/api/session` gets the token as a query parameter); pasted tokens are trimmed.
- `index.html`: IDS module version bumped so browsers load the new planner.

## 2026-10-19

### Added

- **Churn risk (XGBoost)**
  - `ml/` pipeline: labelling, point-in-time snapshots, features, training with baselines, calibration, publish gate, scoring, monitoring and drift.
  - Tests, Colab notebook and model card.
  - New page **Growth & churn → Churn risk**, with a call list, detail drawer, CSV export, drivers, timing, label bridge, model checks, segments, and method & limits.
  - New `gxchurn.js` loader. `gxcsv.js` recognises a Drive subfolder named `Churn Model` as set `churn`.
  - Executive overview: one-line churn-risk summary on the growth card.
- **Data sync:** CSV files load one at a time, newest first, with a progress bar. The open page updates after each file.
- **IDS:** anchor blocks (cell + 8 neighbours, ≥ 4 h of work), floaters, SLA-first ordering (working hours, paused on reschedule), and a 12:00 rebalance.

### Changed

- The proxy fallback retries dropped requests. The map loads in two parallel requests at a time instead of six.
- Module versions bumped.
