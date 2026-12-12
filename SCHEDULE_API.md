# API Jadwal IDS untuk GX One dan GX Technician

API baca (read-only) yang memberikan urutan kunjungan Work Order **WWR dan WCM** dari IDS: urutan per team, ETA, jarak, waktu tempuh, check-in/out, konfirmasi pelanggan, dan catatan dispatcher.

Bentuknya mengikuti API Work Order GX One (`/api/partner/v3/work-orders`). Field yang sama dengan GX One memakai nama yang sama. Data khusus IDS ada di blok `ids`.

Alur: **IDS → GX One (server) → aplikasi GX Technician.** Token hanya untuk server GX One, jangan ditanam di aplikasi mobile.

Dokumentasi Postman: import `postman/IDS_Schedule_API.postman_collection.json` (dan `postman/IDS_Schedule_API.postman_environment.json`) ke Postman. Isi variabel `baseUrl` dan `ids_token`.

## 1. Pasang (admin, sekali saja)

Apps Script tidak bisa membaca header HTTP. Karena itu ada **gateway** kecil (Cloudflare Worker, gratis) di depan proxy: gateway membaca header `Authorization`, lalu meneruskan token ke proxy di dalam body POST. Token tidak pernah ada di URL.

1. Upload isi zip ke GitHub seperti biasa.
2. Apps Script proxy:
   - ganti isi file **roles** dengan `apps-script/roles.gs` (baris pertama `LIVE26`)
   - ganti isi file **schedule** dengan `apps-script/schedule.gs` (baris pertama `LIVE33`; kalau belum ada: **+ → Script**, nama `schedule`)
   - ganti isi file **wo** dengan `apps-script/wo.gs` (baris pertama `LIVE31`): menyimpan `id` WO dari GX One, termasuk WO yang sudah Closed
   - Cmd + S
3. **Deploy → Manage deployments → Edit → New version → Deploy.** URL web app tetap sama.
4. Pilih file **schedule**, fungsi **gxScheduleKey** → **Run**. Log menampilkan `GX_SCHEDULE_KEY`. Itu token untuk GX One.
5. Gateway (Cloudflare):
   - Daftar/masuk di dash.cloudflare.com (akun gratis).
   - **Workers & Pages → Create → Create Worker**, nama `gx-ids-api` → **Deploy**.
   - **Edit code**, hapus isi bawaan, tempel isi `gateway/ids-api-worker.js` → **Deploy**.
   - Alamat gateway tampil di atas, misalnya `https://gx-ids-api.<akun>.workers.dev`. Buka `<alamat>/api/v1/health` di browser: harus muncul `"code":200`.
6. Reload semua layar IDS. Tunggu 1 menit, lalu jalankan **gxScheduleTest**. Log harus menampilkan jumlah WO per cabang.
7. Kirim ke tim GX One: alamat gateway, file Postman, dan token (lewat jalur pribadi).

Setelah deploy LIVE33, jalankan sekali **gxScheduleArchiveNow** (file **schedule**). Fungsi ini menyalin hari-hari yang ada di salinan Drive ke folder arsip "IDS schedule archive (jangan diubah)", supaya history tidak hilang saat hari itu keluar dari salinan 3 hari. Setelah itu arsip berjalan sendiri. **gxScheduleRangeTest** mengukur lama jawaban untuk rentang 7, 30 dan 60 hari.

Ganti token: jalankan **gxScheduleKeyNew** (token lama langsung tidak berlaku).

## 2. Endpoint

Base URL: `https://cx.dps.globalxtreme.net` (nginx server dashboard meneruskan `/api/v1/` ke gateway, lihat `deploy/ids-api.nginx.conf`). Alamat gateway langsung `https://gx-ids-api.athonk-2511.workers.dev` juga bisa.

Header: `Authorization: {{ids_token}}` (boleh juga `Bearer {{ids_token}}`).

```bash
curl --request GET '{{baseUrl}}/api/v1/work-orders' --header 'Authorization: {{ids_token}}'
```

```bash
curl --request GET '{{baseUrl}}/api/v1/work-orders/cid/:cid' --header 'Authorization: {{ids_token}}'
```

```bash
curl --request GET '{{baseUrl}}/api/v1/work-orders/:woNumber' --header 'Authorization: {{ids_token}}'
```

- HTTP status sama dengan `status.code` di body: 200 OK, 400 parameter salah, 401 token salah atau tidak ada, 404 tidak ada WO yang cocok (`Result not found`) atau path salah, 405 selain GET, 502 proxy tidak bisa dihubungi.
- Token di URL (`?key=` atau `?token=`) ditolak dengan 400. Proxy Apps Script juga menolak token di URL.
- `GET /api/v1/health` (tanpa token) untuk cek gateway hidup.

### Parameter daftar

| Parameter | Contoh | Arti |
| --- | --- | --- |
| `date` | `02/12/2026` atau `2026-12-02` | Tanggal list IDS. Default: hari ini (WITA). Hanya WO yang ada di route team pada list IDS tanggal itu |
| `startDate`, `endDate` | `05/12/2026`, `11/12/2026` | Rentang tanggal list IDS (termasuk kedua ujung), maksimal 93 hari. Kalau diisi, `date` diabaikan. Isi salah satu saja = satu hari itu |
| `sort` | `asc` | Urutan hari untuk rentang. Default `desc` (hari terbaru dulu). Di dalam satu hari tetap urutan rute |
| `latestOnly` | `true` | Untuk rentang: satu WO hanya muncul sekali, dari hari terakhirnya. Default: setiap hari tampil |
| `typeCodes` | `WWR,WCM` | Jenis WO. Default: keduanya |
| `companyOffice` | `Bali` | Cabang (cukup sebagian nama) |
| `employeeId` | `GX0101` | Hanya rute team tempat teknisi ini terhubung, ditambah WO yang ditugaskan ke dia di GX One |
| `team` | `3` | Nomor team di IDS |
| `status` | `scheduled,onway` | Kode `ids.status.code`, pisahkan dengan koma |
| `includeDeferred` | `true` | Ikut WO H+1 (ditunda ke hari berikutnya). Default: tidak |
| `includeCancelled` | `true` | Ikut WO yang dibatalkan di IDS. Default: tidak |
| `includeCarriedOver` | `true` | Ikut WO list kemarin yang belum check-out, dengan `ids.carriedOver: true`. Default: tidak |
| `page`, `limit` | `1`, `100` | Halaman. `limit` maksimal 500 |

Contoh rute satu teknisi hari ini:

```bash
curl --request GET '{{baseUrl}}/api/v1/work-orders?employeeId=GX0101' --header 'Authorization: {{ids_token}}'
```

Urutan hasil: per jenis, per cabang, per team, lalu nomor urut. Kalau diminta: WO H+1 dan WO batal di akhir, lalu WO kemarin yang belum selesai.

### Aturan tanggal (LIVE31)

- Satu WO masuk daftar tanggal X kalau WO itu ada di **route team** pada list IDS tanggal X. WO H+1, WO batal, dan WO kemarin yang belum selesai tidak ikut, kecuali diminta lewat parameter di atas.
- WO yang check-in-nya terjadi sebelum tanggal X tidak dihitung sebagai pekerjaan tanggal X.
- `startDate` = tanggal mulai kerja (check-in, atau ETA kalau belum check-in). `endDate` = tanggal selesai (check-out, atau perkiraan selesai). Biasanya sama. `endDate` hanya jatuh di hari berikutnya kalau pekerjaannya memang lewat tengah malam. Untuk WO H+1, keduanya = hari berikutnya (hari paling cepat bisa dikerjakan).
- Jadwal satu hari **dikunci** setelah jam kerja hari itu selesai (19:00 waktu lokal, atau 60 menit setelah shift terakhir selesai kalau lebih malam). Setelah itu, plan besok yang disusun dispatcher di board hari ini tidak lagi menimpa daftar hari ini. Check-in dan check-out WO hari itu tetap diperbarui.

### Rentang tanggal (history teknisi)

Contoh riwayat 30 hari satu teknisi, termasuk pekerjaan hari ini:

```bash
curl --request GET '{{baseUrl}}/api/v1/work-orders?startDate=13/11/2026&endDate=12/12/2026&employeeId=GX0101' --header 'Authorization: {{ids_token}}'
```

- Satu WO bisa muncul di beberapa hari kalau memang masuk list IDS di hari-hari itu (misalnya dijadwal ulang tanggal 5, dikerjakan tanggal 10). Tiap kemunculan membawa status hari itu di `ids.status` dan tanggal list di `ids.date`. Pakai `latestOnly=true` kalau cukup kondisi terakhir.
- Rentang boleh 7, 30, 60 hari atau tanggal bebas, maksimal 93 hari per request. Untuk lebih dari itu, panggil per bagian.
- History tersedia mulai **11 Desember 2026**. Data sebelum tanggal itu tidak tersimpan dalam bentuk jadwal API.
- Tanggal di masa depan boleh dipakai (misalnya `endDate` besok), dan isinya ada setelah dispatcher menyiapkan plan besok.

### Tidak ada hasil

Kalau tanggal, rentang, atau filter tidak menemukan WO (termasuk halaman di luar `totalPage`), jawabannya HTTP **404**:

```json
{ "status": { "code": 404, "message": "Result not found" }, "result": [], "pagination": { "page": 1, "limit": 100, "total": 0, "totalPage": 0 } }
```

### Cari satu WO

`/work-orders/{woNumber}` dengan `startDate`/`endDate`: dicari di rentang itu, hari terbaru dulu. Dengan `date`: hanya list IDS tanggal itu (termasuk H+1 dan batal). Tanpa keduanya: dicari di hari ini, besok, lalu 3 hari ke belakang, supaya WO yang sudah Closed masih bisa ditelusuri. 404 kalau tidak ada di mana pun.

## 3. Bentuk jawaban

```json
{
  "status": { "code": 200, "message": "OK" },
  "result": [ { ...work order... } ],
  "pagination": { "page": 1, "limit": 100, "total": 187, "totalPage": 2 }
}
```

`/work-orders/{woNumber}` menjawab `result` berupa satu objek, seperti GX One.

### Satu work order

```json
{
  "id": "127001-91d4f719-0582-4d90-9a93-be36b60b65cf",
  "number": "WWR-11261835787801",
  "type": { "code": "WWR", "name": "Wiredown" },
  "status": { "name": "Open" },
  "report": { "status": { "name": "Open" } },
  "priority": { "name": "VIP" },
  "category": { "name": "Wiredown" },
  "problem": "LOS",
  "companyOffice": { "name": "GlobalXtreme Bali" },
  "area": "Kerobokan Kelod",
  "date": "02/12/2026",
  "startDate": "02/12/2026",
  "endDate": "02/12/2026",
  "createdAt": "02/12/2026 07:12:00",
  "latitude": -8.6512,
  "longitude": 115.1634,
  "serviceLocation": {
    "circuitId": "250 130 403",
    "userId": "budiG1A",
    "holderName": "Budi",
    "packageName": "Lite 300",
    "productVariant": { "alias": "Lite 300", "product": { "name": "Lite" } },
    "status": { "name": "Active" }
  },
  "technician": { "employeeId": "GX0101", "fullName": "Awa Saputra" },
  "technicians": [
    { "employeeId": "GX0101", "fullName": "Awa Saputra", "primary": true },
    { "employeeId": "GX0102", "fullName": "Ahmad Basit", "primary": false }
  ],
  "ids": {
    "date": "02/12/2026",
    "startDate": "02/12/2026",
    "endDate": "02/12/2026",
    "startAt": "02/12/2026 10:31:00",
    "endAt": "02/12/2026 11:16:00",
    "carriedOver": false,
    "status": { "code": "scheduled", "name": "Terjadwal" },
    "sequence": 2,
    "totalStops": 7,
    "jobsBefore": 1,
    "team": {
      "number": 1, "name": "Awa & Ahmad", "area": "Kerobokan",
      "technicians": [ { "employeeId": "GX0101", "fullName": "Awa Saputra", "primary": true } ],
      "hub": { "name": "GlobalXtreme HQ", "latitude": -8.6638, "longitude": 115.1674 },
      "shiftStart": "09:00", "shiftEnd": "17:00",
      "lunch": { "from": "12:00", "to": "13:00" }
    },
    "eta": "02/12/2026 10:31:00",
    "etaWindow": { "from": "10:35", "to": "12:35", "timezone": "WITA" },
    "estimatedFinish": "02/12/2026 11:16:00",
    "workMinutes": 45,
    "travel": {
      "from": { "kind": "workOrder", "number": "WWR-11261835787700", "latitude": -8.65, "longitude": 115.16 },
      "driveMinutes": 26, "distanceKm": 8.2, "source": "road"
    },
    "previousNumber": "WWR-11261835787700",
    "nextNumber": "WCM-11261835787900",
    "checkIn": null,
    "checkOut": null,
    "customerConfirmation": { "code": "confirmed", "name": "Confirmed" },
    "dispatcherNote": { "text": "Bawa ONT cadangan", "by": "Andry", "at": "02/12/2026 08:00:00" },
    "teamMembersInGxOne": [ { "fullName": "Ahmad Basit", "employeeId": "GX0102" } ],
    "deferredReason": null,
    "newToday": true,
    "warnings": [ "Lunch 12:00–13:00 included" ],
    "navigationUrl": "https://www.google.com/maps/dir/?api=1&destination=-8.6512,115.1634",
    "updatedAt": "02/12/2026 10:02:14",
    "fresh": true
  }
}
```

### Field dari GX One (diteruskan IDS)

`number, type, status, report.status, priority, category, problem, companyOffice, area, date, createdAt, latitude, longitude, serviceLocation, technician`. Isinya sama dengan yang dibaca IDS dari GX One. Field GX One lain (alamat, kontak, catatan GX One) tidak ada di sini; GX One bisa menggabungkannya lewat `number`.

Tambahan:

- `id`: ID work order di GX One (contoh `127001-91d4f719-…`), dipakai GX One untuk menelusuri history WO. Mulai LIVE31 tetap terisi setelah WO **Closed**: ID disimpan di snapshot jadwal begitu pertama kali diketahui. WO yang ID-nya belum pernah terbaca (misalnya sudah Closed sebelum masuk list) dibaca sekali dari GX One (`/work-orders/{woNumber}`). `null` hanya kalau GX One sendiri tidak mengenal nomor itu; dicoba lagi paling cepat 15 menit kemudian.
- `startDate`, `endDate`: tanggal mulai dan selesai pekerjaan, lihat Aturan tanggal.
- `serviceLocation.userId` (user ID pelanggan) dan `technicians` (teknisi team IDS, urut sesuai team).

### Blok `ids`

| Field | Arti |
| --- | --- |
| `date` | Tanggal jadwal |
| `startDate`, `endDate` | Sama dengan `startDate` dan `endDate` di luar blok: tanggal mulai dan selesai pekerjaan |
| `startAt`, `endAt` | Jam mulai (check-in, atau ETA kalau belum check-in) dan jam selesai (check-out, atau perkiraan selesai). Bisa jatuh di tanggal `endDate` |
| `carriedOver` | `true` = WO dari list kemarin yang belum check-out. Hanya muncul dengan `includeCarriedOver=true` |
| `status.code` | `scheduled` terjadwal · `late` lewat ETA belum check-in · `onway` dalam perjalanan · `onsite` di lokasi · `done` selesai · `mass` tertunda gangguan massal · `break` tertunda istirahat · `resched` pelanggan minta jadwal ulang · `next` ditunda H+1 · `cancel` dibatalkan di IDS |
| `sequence`, `totalStops` | Urutan kunjungan dalam team, dan jumlah stop team itu |
| `jobsBefore` | WO sebelum ini yang belum selesai |
| `team` | Nomor, nama, area kerja, teknisi, hub berangkat, jam shift, jam makan siang |
| `eta`, `estimatedFinish` | Perkiraan tiba dan selesai |
| `etaWindow` | Jendela 2 jam untuk pelanggan, sama dengan yang dipakai dispatcher dan DotAI |
| `workMinutes` | Perkiraan lama pekerjaan |
| `travel` | Dari mana (WO sebelumnya atau hub), menit tempuh, km. `source: road` = rute jalan (OSRM), `estimate` = garis lurus × faktor jalan |
| `previousNumber`, `nextNumber` | WO sebelum dan sesudahnya di rute |
| `checkIn`, `checkOut` | Dari tracker atau GX One, mana yang lebih dulu |
| `customerConfirmation` | Sama dengan pilihan di board IDS: `notContacted` Not contacted · `confirmed` Confirmed · `noAnswer` No answer · `rescheduleRequested` Asks to reschedule · `cancelled` Cancelled. Begitu dispatcher mengganti pilihan di IDS, nilai ini ikut berubah pada snapshot berikutnya (biasanya beberapa detik, selama layar IDS terbuka) |
| `dispatcherNote` | Catatan dispatcher di kartu WO |
| `teamMembersInGxOne` | Anggota team yang tercatat di WO GX One |
| `deferredReason` | Untuk H+1: `customer`, `pending`, `internal`, `manual` |
| `newToday` | WO masuk setelah plan dibuat dan belum dicek dispatcher |
| `warnings` | Catatan dari board (SLA, VIP, terlambat, makan siang, dan lain-lain) |
| `navigationUrl` | Link Google Maps ke lokasi |
| `updatedAt`, `fresh` | Kapan snapshot terakhir dikirim layar IDS. `fresh: false` = jadwal hari ini lebih dari 30 menit tidak diperbarui |

Format tanggal sama dengan GX One: `dd/MM/yyyy HH:mm:ss`, waktu lokal cabang (WITA untuk Bali, Balikpapan, Samarinda; WIB untuk Malang dan Jakarta).

## 4. Cara kerja dan batasan

- Jadwal dihitung di layar IDS (dashboard dispatcher dan TV arrivals). Setiap layar yang terbuka mengirim jadwal hari ini saat ada perubahan, dan minimal tiap 5 menit. Jadwal **besok** terkirim saat dispatcher membuka tampilan **Besok**.
- Kalau tidak ada layar IDS yang terbuka, data tidak diperbarui dan `fresh` menjadi `false`. Sebaiknya GX One menampilkan peringatan ke teknisi kalau `fresh` false.
- Data disimpan di cache proxy (6 jam) dan salinan Drive (3 hari terakhir), jadi tetap terbaca walau cache kosong. Hari yang lebih lama disimpan di arsip Drive, satu file per hari, dan dibaca beberapa file sekaligus untuk rentang tanggal.
- Saran polling dari GX One: **tiap 1–2 menit**. Apps Script punya kuota harian, jadi jangan dipanggil langsung dari setiap HP teknisi.
- API ini hanya membaca. Perubahan (check-in, check-out, urutan) tetap lewat GX One atau IDS.

