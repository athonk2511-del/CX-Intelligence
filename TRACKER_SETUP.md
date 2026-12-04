# Tracker internal GX One untuk IDS

IDS membaca posisi teknisi dari API GX One lewat proxy Apps Script (`track.gs`), menggantikan Traccar. Token yang dipakai sama dengan WO (`GX_WO_TOKEN`). Posisi diperbarui sekitar 30 detik sekali.

Traccar tetap dipakai sampai `GX_TRACK_SOURCE` diisi `gxone`. Pengaturan Traccar tidak dihapus.

## 1. Pasang

1. Upload isi zip ke repo (dan server dashboard).
2. Apps Script: **+ → Script**, nama `track`, tempel isi `apps-script/track.gs`. Ganti isi `Roles.gs` dan `WO.gs` dengan versi terbaru. Baris pertama tiap file menyebut versinya: `WO.gs` LIVE6, `Roles.gs` LIVE13, `track.gs` LIVE17.
3. Pilih file **track**, fungsi **gxTrackTest** → **Run**. Salin seluruh log. Log tidak memuat nama, employee ID, atau koordinat.
4. **Jangan lanjut ke langkah 2 sebelum log diperiksa.**

## 2. Aktifkan

1. **Deploy → Manage deployments → Edit → New version → Deploy.**
2. Tidak perlu menghubungkan teknisi dulu. Itu dilakukan dispatcher tiap pagi (lihat di bawah).
3. Di Apps Script, file **track**, pilih fungsi **gxTrackerOn** → **Run**.
4. Reload semua layar. Di **Info & legenda** harus muncul **Live from GX One tracker**.

Kembali ke Traccar: jalankan **gxTrackerOff**, lalu reload semua layar.

| Fungsi | Artinya |
| --- | --- |
| `gxStatus` | Melihat sakelar mana yang menyala |
| `gxTrackerOn` / `gxTrackerOff` | Tracker GX One / Traccar |
| `gxWoLiveOn` / `gxWoLiveOff` | WO live dari GX One / file CSV |

Halaman Script Properties hanya bisa menampilkan 50 baris dan sudah penuh oleh potongan plan IDS, jadi pakai fungsi ini. **Jangan menyimpan dari halaman itu saat IDS sedang dipakai**, karena nilai plan yang lama bisa ikut tersimpan.

## Alur harian dispatcher

1. **Malam:** klik **Besok**. Plan per area sudah dibuat otomatis tanpa nama team (lihat PLAN_HARIAN.md); tinggal dicek.
2. **Pagi:** tugaskan teknisi di GX One sesuai list team di IDS. Dalam 1 sampai 2 menit nama team dan tracker-nya terisi sendiri, bertanda **GX**. Tidak perlu mengisi satu per satu di IDS.
3. Satu team memakai teknisi yang memegang WO terbanyak di team itu. Yang dihitung hanya penugasan untuk hari itu: date of work hari itu, sudah check-in atau selesai hari itu, atau teknisinya berubah sejak hari dimulai. Penugasan lama dari kemarin diabaikan.
4. Teknisi diganti di GX One (misalnya sakit): nama team dan tracker ikut berganti setelah semua WO terbuka team itu dipindah ke penggantinya.
5. Isian manual di IDS selalu menang dan tidak ditimpa. Klik **ikuti GX One** di header team untuk kembali otomatis. Partner ikut terisi kalau tercantum di minimal setengah WO teknisi itu di team tersebut.
6. Setelah team terisi, WO baru yang ditugaskan di GX One ke teknisi itu pindah ke team-nya. Penugasan yang sudah ada sebelumnya tidak memindahkan WO, supaya plan area tidak berubah.

Nama dengan kurang dari 3 huruf, nama yang cocok ke beberapa orang, dan teknisi yang tidak ada di daftar GX One harus dipilih manual. Titik hijau = online.

## Perbedaan dengan Traccar

- Team punya tracker lewat teknisi yang dihubungkan. Pemasangan tracker otomatis (AUTO) mati, karena HP melekat pada teknisi.
- Kalau API tidak mengirim kecepatan, IDS menghitungnya dari dua posisi terakhir. Posisi pertama dianggap masih bergerak, supaya teknisi yang lewat tidak langsung check-in.
- Posisi yang lebih tua dari 10 menit tidak dipakai untuk auto check-in / check-out, sama seperti sebelumnya. Interval pengiriman aplikasi sebaiknya paling lama 2 menit.
- Lokasi hanya dikirim ke layar untuk teknisi yang punya WO aktif di GX One atau dihubungkan ke team. Yang lain hanya namanya, untuk daftar pilihan. Device ID tidak pernah dikirim; jenis device, baterai, dan status charge dikirim untuk info di peta.
- Teknisi dengan `trackingEnabled` = false tidak ditampilkan.
- Kalau GX One tidak bisa dibaca tiga kali berturut-turut, IDS menampilkan **GX One tracker not reachable**, dan auto check-in serta alarm berhenti sampai pulih.

## Pengaturan (Script properties)

| Property | Contoh | Fungsi |
| --- | --- | --- |
| `GX_TRACK_SOURCE` | `gxone` | Mengaktifkan tracker GX One |
| `GX_TRACK_MAP` | `{"time":"lastSeen"}` | Nama field berbeda. Kunci: emp, name, lat, lng, time, speed, battery, model, charge, office, on |
| `GX_TRACK_QUERY` | `companyOfficeIds=1` | Filter tambahan daftar posisi |

## Jam tiba sebagai pembanding check-in

- Jam tiba per WO (`arrival.arrivedAt`) dibaca dari `/technician-trackings/:employeeId`, saat jumlah kedatangan teknisi itu berubah, atau tiap 15 menit selama HP-nya mengirim posisi. Paling banyak 5 teknisi per pembacaan, jadi setelah cache kosong semua jam tiba terkumpul dalam sekitar 10 menit.
- Kartu WO menampilkan jam tiba dan jaraknya. Selisih sampai 15 menit dianggap **sesuai**. Selisih lebih besar, atau sudah tiba lebih dari 10 menit tapi belum check-in di IDS, masuk panel **VALIDASI GX ONE**.
- Hanya pembanding: status, urutan, dan ETA tidak berubah.
- Hanya berlaku kalau `GX_TRACK_SOURCE` = `gxone`.

Endpoint `arrivals` (menjawab 404 pada 30 November) dan `settings` belum dipakai; `gxTrackTest` memeriksa isinya.

## Riwayat jejak (track.gs LIVE29)

- track.gs LIVE29 menyimpan posisi teknisi ke spreadsheet **IDS History** (butuh history.gs) di sheet "Trail yyyy-MM-dd". Titik disimpan kalau teknisi pindah lebih dari 25 m atau tiap 5 menit. Sheet lebih dari 35 hari dihapus otomatis.
- Titik hanya tercatat saat ada layar IDS yang terbuka. Supaya tercatat terus sepanjang hari: Apps Script → **Triggers** (ikon jam) → **Add trigger** → fungsi `gxTrailTick` → **Time-driven** → **Minutes timer** → **Every minute** → Save.
- Di dashboard: klik ikon teknisi di peta IDS untuk membuka jejak, lalu pakai Play, Pause, Stop atau tarik slider.

