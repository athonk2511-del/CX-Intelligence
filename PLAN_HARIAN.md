# Plan IDS per tanggal dan history (LIVE13)

## Pasang

1. Upload isi zip ke repo (dan server dashboard).
2. Apps Script: ganti isi **Roles.gs** dan **track.gs** dengan versi terbaru (baris pertama `LIVE13`).
3. Apps Script: **+ → Script**, nama `history`, tempel isi `apps-script/history.gs`.
4. Di file **history**, jalankan **gxHistSetup** satu kali dan setujui izinnya. Log menampilkan alamat spreadsheet **CX Intelligence · IDS History** di Google Drive pemilik script. Spreadsheet ini privat dan berisi nama pelanggan, jadi jangan dibagikan sembarangan.
5. **Deploy → Manage deployments → Edit → New version → Deploy**, lalu reload semua layar IDS dan TV arrivals.

Tanpa langkah 3 dan 4 plan per tanggal tetap jalan; hanya history yang belum tersimpan.

## Cara kerja

- **Hari ini:** board seperti biasa.
- **Besok:** dibuat otomatis per area dari WO H+1, tanpa nama team. Ikut berubah sendiri saat H+1 berubah. Dispatcher bisa memindahkan WO, konfirmasi pelanggan, dan mengisi nama lebih awal. Sebelum disentuh dispatcher, susunannya dihitung ulang paling cepat tiap 10 menit kalau H+1 berubah; setelah disentuh, susunannya dipertahankan dan WO baru hanya ditambahkan.
- **Ganti hari:** plan besok menjadi plan hari ini saat layar dispatcher pertama terbuka. Tidak ada lagi tombol Prepare plan atau pertanyaan "keep this plan".
- **WO terlewat:** tetap tercatat di history team dan teknisi hari itu. Di hari baru WO masuk ke team yang memegang area tersebut dengan tanda **TERLEWAT**, atau ke H+1 kalau tidak muat. Mulai 30 menit setelah jam kerja team selesai, WO yang belum dimulai sudah ikut di plan besok.
- **Nama team dan teknisi** tersimpan per tanggal dan per cabang. Nama hari ini tidak terbawa ke besok.
- **Pending** masuk ke team hanya kalau date of work di GX One sama dengan tanggal plan. Selain itu tetap di H+1.
- **WO yang masuk setelah jam kerja** langsung ke H+1, jadi masuk plan besok.
- WO yang sudah dikonfirmasi atau diatur dispatcher untuk besok tidak ditarik ke team yang kosong hari ini.
- Check-out kemarin yang belum Checked Out di GX One ada di panel **WO TERTAHAN**, tidak lagi sebagai kartu di urutan team.

## Filter

Pilih **Tanggal, Bulan, Tahun** di atas board, atau pakai ◀ ▶, **Hari ini**, **Besok**.

| Pilihan | Isi |
| --- | --- |
| Tanggal lewat | History: team, nama teknisi, WO, ETA, check-in, check-out, status. Tidak bisa diubah |
| Besok | Plan otomatis, bisa diubah |
| Lusa dan seterusnya | WO yang date of work-nya tanggal itu. Plan per team dibuat H-1 |
| Tanggal = Semua | Rekap satu bulan: jumlah team, WO, selesai, belum, dan teknisi per hari |

## Batas history

- Mulai terisi sejak LIVE13 aktif; hari sebelumnya tidak bisa dimunculkan.
- Disimpan sekitar tiap 5 menit selama ada layar dispatcher yang terbuka. Perubahan setelah layar terakhir ditutup tidak tercatat.
