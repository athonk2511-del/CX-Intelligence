# WO live dari GX One: cara pasang

IDS membaca work order WWR dan WCM langsung dari API GX One lewat proxy Apps Script. Token hanya ada di Script properties, tidak di browser, repo, atau URL.

Di mode `live`, IDS dan TV arrivals **tidak memakai CSV Google Drive sama sekali**: koordinat, nama, User ID, area, produk, dan status akun pelanggan diambil dari API WO.

Alur: GX One → Apps Script (`wo.gs`, satu snapshot sekitar 1 menit untuk semua layar) → IDS (cek setiap 60 detik).

| Endpoint GX One | Dipakai untuk | Kapan dipanggil |
| --- | --- | --- |
| `GET /work-orders` | Sumber plan IDS. Dibaca per jenis (WWR, WCM) dan status (Open, In Progress, Pending), 200 baris per halaman | Sekitar 1 menit sekali, satu pembacaan untuk semua layar |
| `GET /work-orders/cid/:cid` | Pencarian: semua WO satu pelanggan | Saat dispatcher klik **Cek langsung di GX One** |
| `GET /work-orders/:woNumber` | Anggota team dan jam check-in/check-out; pencarian satu WO | Saat WO berubah (paling banyak 15 sekali baca), dan saat dispatcher klik **Cek langsung di GX One** |

## 1. Pasang di Apps Script

1. Editor proxy → **+** → **Script** → nama `wo` → tempel seluruh isi `apps-script/wo.gs` → Save.
2. Ganti isi file `roles` dengan `apps-script/roles.gs` terbaru.
3. **Project Settings → Script properties → Add script property**: `GX_WO_TOKEN` = token internal GX One, persis seperti nilai header `Authorization`. Jangan kirim token lewat chat atau simpan di repo.

## 2. Tes API

Pilih fungsi **gxWoTest** → **Run**. Kalau diminta izin, setujui (Apps Script perlu izin memanggil layanan luar). Buka **Execution log**:

- **Search by cid** dan **Search by WO number** harus OK. Keduanya mengetes endpoint pencarian.
- Baris terakhir **OK**: lanjut ke langkah 3.
- **PROBLEMS**: salin log itu ke Claude. Log hanya berisi nama field, tipe, dan nilai status/priority/kategori/cabang, tanpa data pelanggan. Cek juga **Account status** (nilai yang dikenal: Active, Blocked, Termination), **Form of user id**, dan **Without usable coordinates**.

Pengaturan kalau bentuk API berbeda (Script properties, tanpa ubah kode):

| Property | Contoh | Kapan dipakai |
| --- | --- | --- |
| `GX_WO_QUERY` | `companyOfficeIds=1` | Filter tambahan, misalnya hanya cabang Bali (1). Malang 4, Balikpapan 2 |
| `GX_WO_DAYS` | `60` | Umur WO open yang dibaca (hari). Default 60, harus lebih besar dari max age IDS |
| `GX_WO_PARALLEL` | `off` | Opsional. Isi `off` untuk kembali membaca GX One satu halaman per satu (cara sebelum LIVE32), misalnya kalau GX One membatasi request paralel |
| `GX_WO_MAP` | `{"cid":"customer.code","statusValues":{"3":"In Progress"}}` | Nama field atau kode status berbeda. Kunci: wo, cid, status, created, prio, cat, sol, dow, branch |

## 3. Deploy dan live

Urutannya penting:

1. Upload `index.html`, `gxdata.js`, `gxdispatch.js` ke repo dan hosting dashboard. IDS masih memakai file WO.
2. **Reload semua layar IDS dan TV arrivals** supaya memakai versi baru.
3. Pastikan **gxWoTest** OK, lalu **Deploy → Manage deployments → Edit → New version → Deploy**. Dalam sekitar 1 menit IDS menjadi **LIVE dari GX One**.

Layar versi lama yang belum di-reload tidak bisa menyimpan plan atau mengirim ETA, dan menampilkan pesan untuk reload.

| `GX_WO_MODE` | Arti |
| --- | --- |
| kosong atau `live` | IDS memakai GX One (default setelah token diisi) |
| `off` | Kembali ke file WO. Upload file WO terbaru dulu |
| `compare` | IDS memakai file WO, admin melihat bedanya dengan GX One |

Mode bisa diubah kapan saja tanpa deploy ulang, lewat fungsi **gxWoLiveOn** atau **gxWoLiveOff** di file **track** (halaman Script Properties sudah penuh).

## Kecepatan (LIVE32)

- Proxy membaca halaman list GX One secara paralel: halaman 1 dari keenam list (WWR/WCM × Open, In Progress, Pending) diminta sekaligus, lalu sampai 3 halaman per list sekaligus. WO yang keluar dari list (Closed/Cancelled) juga dikonfirmasi sekaligus. Hasilnya sama dengan cara lama, hanya lebih sedikit menunggu.
- Saat halaman IDS dibuka atau Re-sync ditekan, layar langsung memakai snapshot terakhir di proxy (maksimal 30 menit) dan tidak menunggu pembacaan GX One. Kalau snapshot itu sudah lewat interval baca, layar langsung meminta yang baru di belakang layar dan board diperbarui sendiri begitu datanya siap.
- Cek kecepatan: jalankan **gxWoSpeedTest** di editor. Log menampilkan lama baca satu halaman per satu dibanding paralel, dan apakah hasilnya sama. Lama baca terakhir juga tersimpan di snapshot (`readMs` di jawaban `action=wo`).

## Pengaman

- Daftar tidak lengkap, status tidak dikenal, priority tidak terbaca, atau daftar kosong: snapshot ditolak, IDS tetap memakai yang terakhir dan menampilkan alasannya.
- WO yang hilang dari daftar dicek satu per satu ke GX One. WO hanya keluar dari plan kalau GX One menyatakan Closed, Cancelled, atau tidak mengenal nomornya.
- Jumlah WO open turun lebih dari separuh: baru dipakai setelah tiga kali baca berturut-turut.
- API putus: IDS memakai data terakhir dan menampilkan **DATA LIVE TERPUTUS**. Layar yang baru dibuka tanpa data menyembunyikan board dan tidak mundur ke file lama. Kalau putus lama: upload file WO terbaru, lalu set `off`.

## Pencarian langsung

Tombol **Cek langsung di GX One** muncul di kotak pencarian IDS (mode `compare` dan `live`) kalau WO tidak ada di jadwal dan yang dicari CID lengkap, nomor WO lengkap, atau satu pelanggan saja. Hasilnya hanya penjelasan dan tidak mengubah plan. Pencarian yang sama dijawab dari cache selama 30 detik.

## WO selesai

- **In Progress + Checked Out** (aplikasi teknisi) dianggap selesai, sama seperti Closed. Hanya berlaku di mode `live`.
- WO yang selesai hari ini tetap di rute team sebagai Checked out sampai akhir hari, supaya ETA WO berikutnya dihitung dari jam dan lokasi selesai yang benar. WO Cancelled langsung keluar.
- Jam selesai memakai `updatedAt` GX One saat WO pertama kali terlihat selesai. Kalau tracker atau dispatcher sudah mengisi check-out, jam itu yang dipakai.
- Dispatcher masih bisa mengembalikan status hari itu. Kunjungan ulang setelah Checked Out memakai WO baru dari dispatcher.
- In Progress yang belum Checked Out berarti pekerjaan masih berlangsung, jadi tetap di plan.

## Validasi tracker dengan GX One

- Siapa duluan: check-in dan check-out yang lebih dulu tercatat di IDS, dari tracker atau GX One, yang dipakai berikut jamnya (mode `live`). Sumber satunya tidak mengganti, hanya mencocokkan: kartu menampilkan **sesuai** atau **belum sesuai**, setelah jeda 10 menit.
- Check-in GX One berlaku untuk WO In Progress dengan laporan Checked In hari ini. Jamnya dari laporan teknisi di detail WO. Kalau detail belum terbaca, dipakai jam perubahan WO (`updatedAt`) atau jam IDS pertama kali melihatnya (selisih 1 sampai 2 menit).
- Dispatcher yang mengembalikan status ke Not started tidak ditimpa lagi oleh check-in yang sama.
- Yang belum sesuai terdaftar di panel **VALIDASI GX ONE**. Posisi WO di rute tidak berubah.
- Check-out kemarin yang belum Checked Out atau Closed di GX One (mode `live`) terdaftar di panel **WO TERTAHAN** dan tidak direncanakan ulang. Hilang sendiri setelah GX One Checked Out atau Closed. Kalau ternyata tracker salah, klik **Masukkan ke IDS**.

## Teknisi yang ditugaskan di GX One

- Team terhubung ke teknisi otomatis dari penugasan WO di GX One, atau manual lewat nama team dan **+ teknisi** (alur harian di TRACKER_SETUP.md). IDS WWR dan WCM masing-masing.
- Penugasan di GX One **setelah** team terhubung memindahkan WO ke akhir rute team itu dalam 1 sampai 2 menit, walaupun jam kerja team sudah penuh. Penugasan sebelum itu tidak memindahkan WO.
- Teknisi diganti di GX One: WO ikut pindah. Teknisi dikosongkan: WO tetap di team terakhir.
- Dispatcher memindahkan WO di IDS: pilihan itu bertahan sampai teknisinya diganti lagi di GX One, atau sampai Re-plan.
- Tidak dipindah: WO On the way, Checked in, Checked out, Pending, tanpa lokasi, dan yang diminta pelanggan untuk dijadwal ulang.
- Laporan teknisi Cancelled atau Rescheduled: nama teknisi lama diabaikan, WO dibagi IDS.
- Teknisi yang belum dihubungkan tampil sebagai peringatan; WO-nya tetap dibagi IDS.
- Arahnya satu: perubahan team di IDS tidak dikirim ke GX One.

## Cara memastikan data benar-benar live

Lakukan untuk WWR dan WCM di mode `live`:

1. Baris status di bawah kotak pencarian: jamnya berganti sekitar tiap menit, dan **perubahan terakhir** bertambah saat ada WO baru, selesai, atau berubah.
2. Buat satu WO, catat jamnya. Harus muncul BARU paling lambat 2 menit.
3. Ubah jadi Pending, lalu Closed atau Cancelled. Plan harus mengikuti paling lambat 2 menit.
4. Bandingkan jumlah WO open dengan GX One pada jam yang sama.
5. Biarkan TV arrivals menyala satu jam, lalu cek jam pembaruannya.

## Batas saat ini

- WO tanpa koordinat, atau dengan status akun selain Active, Blocked, dan Termination, tidak otomatis masuk. Jumlah dan alasannya tampil di bawah kotak pencarian; dispatcher bisa memasukkannya manual.
- Started dari API tidak mengubah status.
- Menu selain IDS (Overview, Tickets, Chat, CSAT, Growth & churn, Customer map) tetap memakai sumber lama, karena API ini hanya berisi WO.
- Mode `compare` memang membandingkan dengan file WO, jadi hanya mode itu yang butuh CSV.
- Kuota Apps Script untuk panggilan keluar dibatasi per hari. Satu pembacaan memakai minimal 6 panggilan.
- WO open yang lebih tua dari `GX_WO_DAYS` tidak dibaca dari API. Sebagian data lama di GX One bernomor format lain.
- Jam dari API dibaca sebagai WITA untuk semua cabang. Bandingkan jam WO Malang dengan GX One setelah live.
