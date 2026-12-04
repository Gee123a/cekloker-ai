<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
<div align="center">

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![License][license-shield]][license-url]
[![Next.js][nextjs-shield]][nextjs-url]
[![Supabase][supabase-shield]][supabase-url]
[![CloudPanel][cloudpanel-shield]][cloudpanel-url]

</div>

<!-- PROJECT LOGO & HEADER -->
<br />
<div align="center">
  

  <h1 align="center">CekLoker.ai</h1>

  <p align="center">
    <strong>Platform Intelijen & Triage Deteksi Penipuan Lowongan Kerja Berbasis Multimodal AI Vision & Crowdsourced Database</strong>
    <br />
    Tugas Besar & Portofolio Proyek Cloud Computing (IMT013) &mdash; Universitas Ciputra Surabaya
    <br />
    <br />
    <a href="https://cekloker.uccca.site"><strong>Kunjungi Aplikasi Live »</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/Gee123a/cekloker-ai/issues">Laporkan Bug</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/Gee123a/cekloker-ai/pulls">Ajukan Fitur</a>
  </p>
</div>

<details>
  <summary><strong>Daftar Isi</strong> (Klik untuk membuka)</summary>
  <ol>
    <li><a href="#tentang-proyek">Tentang Proyek</a></li>
    <li><a href="#fitur-utama">Fitur Utama</a></li>
    <li><a href="#arsitektur--teknologi-cloud">Arsitektur & Teknologi Cloud</a></li>
    <li><a href="#status-fitur--roadmap">Status Fitur & Roadmap (AFL 2 & ALP)</a></li>
    <li><a href="#panduan-instalasi-lokal">Panduan Instalasi Lokal</a></li>
    <li><a href="#skema-database--keamanan">Skema Database & Keamanan</a></li>
    <li><a href="#tim-pengembang">Tim Pengembang</a></li>
    <li><a href="#lisensi--kontak">Lisensi & Kontak</a></li>
  </ol>
</details>

---

## Tentang Proyek

**CekLoker.ai** adalah solusi pertahanan digital berbasis cloud yang dirancang untuk melindungi para pencari kerja (khususnya fresh graduate dan mahasiswa di Indonesia) dari maraknya sindikat lowongan kerja bodong (*fake job scams*), modus penipuan tiket travel interview, kerja paruh waktu rating produk (like/subscribe palsu), hingga sindikat human trafficking (TPPO kamboja/judi online).

Platform ini mengintegrasikan pemindaian gambar bukti chat/poster loker menggunakan model Vision AI canggih, verifikasi entitas real-time terhadap repositori blacklist terpusat, serta radar laporan publik berbasis komunitas yang terdistribusi di infrastruktur cloud bereputasi tinggi.

### Masalah yang Diselesaikan:
- **Kerugian Finansial Pelamar**: Surat panggilan wawancara palsu mencatut BUMN/korporasi ternama yang mewajibkan transfer agen travel tertentu.
- **Pencurian Identitas (KYC Data Harvesting)**: Penipuan form lamaran kerja yang meminta scan KTP, KK, dan selfie buku tabungan.
- **Silo Informasi Penipuan**: Kurangnya database terbuka yang dapat diakses instan oleh publik saat menerima tawaran mencurigakan via WhatsApp/Telegram.

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Fitur Utama

- 🔍 **Scanner AI** (`/scanner` → `/hasil`): unggah screenshot atau tempel teks. Gemini membaca isinya dan memberi skor risiko 0-100 beserta tanda bahaya.
- 🧱 **Aturan tetap + blacklist**: file `.apk`, biaya tiket/travel, permintaan KTP + selfie, email gratisan yang mencatut perusahaan besar, serta kecocokan nomor/rekening/perusahaan hanya bisa **menaikkan** skor.
- 📡 **Radar Blacklist** (`/radar`, `/radar/trail`): cari nomor, rekening, atau perusahaan. Halaman diperbarui tanpa refresh lewat Supabase Realtime.
- 📝 **Lapor Kasus** (`/lapor`): form aduan publik, dengan screenshot bukti opsional yang disimpan di bucket privat. Laporan publik berstatus belum terverifikasi.
- 🕘 **Riwayat** (`/riwayat`): masuk dengan Google, lalu lihat riwayat scan milik sendiri (dibatasi Row Level Security).
- 🚨 **Darurat** (`/darurat`): langkah yang harus dilakukan jika sudah transfer atau mengirim data.
- ✉️ **Kirim hasil ke email** lewat SMTP Purelymail.
- 🛠️ **Admin import** (`/admin/import`): khusus admin. OCR dijalankan di server kami, lalu admin meninjau dan menandai setiap screenshot.
- 📱 **PWA**: bisa dipasang di ponsel dan menerima screenshot lewat menu bagikan.

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Arsitektur & Teknologi Cloud

```
Browser ──HTTPS──▶ Nginx ──▶ Next.js (PM2, port 3080) ──▶ Google Gemini
   │                                   │        └───────▶ Purelymail SMTP
   │                                   ▼
   └──────── Auth + Realtime ──▶ Supabase (PostgreSQL, Auth, Storage, Realtime)
```

| Lapisan | Teknologi |
| :--- | :--- |
| Frontend + API | Next.js 16 (App Router), React 19, CSS biasa (`app/globals.css`) |
| AI | Google Gemini (`gemini-3.1-flash-lite`) |
| Database | Supabase PostgreSQL dengan Row Level Security |
| Auth | Supabase Auth (login Google untuk riwayat scan, login admin) |
| Realtime | Supabase Realtime pada `blacklist_entities` |
| Storage | Supabase Storage, bucket privat `report-evidence` dan `scan-images` |
| OCR admin | Python, RapidOCR (`cv-service/`) |
| Email | Nodemailer + Purelymail SMTP |
| Server | VPS dengan CloudPanel, Nginx, PM2, SSL Let's Encrypt |
| CI/CD | GitHub Actions |

### API

| Endpoint | Fungsi |
| :--- | :--- |
| `POST /api/scan` | analisis screenshot atau teks |
| `POST /api/check` | cek cepat nomor/rekening dari teks |
| `POST /api/report` | kirim laporan (JSON, atau multipart dengan `proof`) |
| `GET /api/radar` | data blacklist dan laporan terbaru |
| `GET /api/trail` | jejak laporan per perusahaan |
| `POST /api/mail/send-result` | kirim hasil scan ke email |
| `POST`, `PUT /api/admin/import` | baca dan simpan screenshot (admin) |

### CI/CD

Push ke `main` menjalankan type check dan build. Jika berhasil, GitHub Actions masuk ke server lewat SSH, mengambil kode terbaru, build ulang, lalu menjalankan ulang aplikasi dengan PM2 (ada jeda singkat saat restart).

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Status Fitur & Roadmap

| Fitur | Status |
| :--- | :---: |
| Scanner AI, aturan tetap, cek blacklist | ✅ |
| Radar + Realtime | ✅ |
| Lapor kasus + bukti di Supabase Storage | ✅ |
| Email hasil scan, halaman darurat, admin import, PWA | ✅ |
| Domain, SSL, CI/CD | ✅ |
| Login Google dan riwayat scan | ✅ |
| Link verifikasi email untuk laporan publik | ⏳ Rencana |
| Menjalankan test otomatis di pipeline | ⏳ Rencana |
| Pencocokan modus dengan `pgvector` | ⏳ Rencana |

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Panduan Instalasi Lokal

**Prasyarat:** Node.js 20 atau lebih baru, npm, Git. Python 3 hanya untuk admin import.

```bash
git clone https://github.com/Gee123a/cekloker-ai.git
cd cekloker-ai
npm install
cp .env.example .env.local
```

Isi `.env.local`: kunci Supabase, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.1-flash-lite`, dan data SMTP. Jangan commit file ini.

Siapkan database di Supabase SQL Editor, berurutan:

1. Semua file di `supabase/migrations/`, sesuai urutan nama
2. `supabase/seed.sql`

Jalankan aplikasi, lalu buka `http://localhost:3000`:

```bash
npm run dev
```

Menjalankan test:

```bash
node --test tests/*.test.mjs
```

OCR untuk admin import (opsional):

```bash
python3 -m venv cv-service/.venv
cv-service/.venv/bin/pip install -r cv-service/requirements.txt
```

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Skema Database & Keamanan

| Tabel / bucket | Isi |
| :--- | :--- |
| `blacklist_entities` | nomor, rekening, dan nama perusahaan yang dilaporkan |
| `fraud_reports` | laporan korban dan publik beserta status verifikasi |
| `scam_scans` | teks hasil baca dan skor setiap scan; ditautkan ke akun bila pengguna login |
| `police_case_studies` | studi kasus dari polisi dan media, dengan tautan sumber |
| `imported_messages` | teks screenshot yang ditinjau admin (hanya service role) |
| `profiles` | profil pengguna Supabase Auth |
| `report-evidence` (Storage) | screenshot bukti laporan, privat |
| `scan-images` (Storage) | screenshot yang di-scan pengguna login, privat, hanya bisa dibaca pemiliknya |

Pengamanan: Row Level Security, rate limit pada endpoint scan, cek, dan lapor, pemeriksaan isi file gambar (maks. 5 MB), serta cek role admin di server.

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Tim Pengembang

Proyek ini dikembangkan oleh tim mahasiswa **Universitas Ciputra Surabaya** pada mata kuliah **Cloud Computing A (IMT013)** di bawah bimbingan dosen koordinator:
**Elizabeth Nathania Witanto, S.Kom., M.Sc., Ph.D.**

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <a href="https://github.com/Gee123a">
          <img src="https://github.com/Gee123a.png" width="100px;" alt="Stevanus Ivan Santoso" style="border-radius:50%;"/><br />
          <sub><b>Stevanus Ivan Santoso</b></sub>
        </a>
        <br />
        <sub>NIM: 0706012410029</sub>
        <br />
        <sub><b>Lead AI & Vision Pipeline Engineer</b></sub>
        <br />
        <small>Gemini Vision Prompt Engineering, Multimodal Pipeline, Architecture Coordination</small>
      </td>
      <td align="center" width="33%">
        <a href="https://github.com/nikigitdev">
          <img src="https://github.com/nikigitdev.png" width="100px;" alt="Nicholas Gerwin Mawardji" style="border-radius:50%;" onerror="this.src='https://github.com/nikiwoi.png'"/><br />
          <sub><b>Nicholas Gerwin Mawardji</b></sub>
        </a>
        <br />
        <sub>NIM: 0706012410015</sub>
        <br />
        <sub><b>Cloud Infrastructure & Database Architect</b></sub>
        <br />
        <small>CloudPanel VPS Deployment, Nginx SSL, Supabase Schema, CI/CD Pipeline</small>
      </td>
      <td align="center" width="33%">
        <a href="https://github.com/JesCe303">
          <img src="https://github.com/JesCe303.png" width="100px;" alt="Jason Christopher" style="border-radius:50%;"/><br />
          <sub><b>Jason Christopher</b></sub>
        </a>
        <br />
        <sub>NIM: 0706012410074</sub>
        <br />
        <sub><b>Frontend Engineer & UX Designer</b></sub>
        <br />
        <small>Next.js App Router, Tailwind UI Components, Responsive Layout, Quality Assurance</small>
      </td>
    </tr>
  </table>
</div>

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

---

## Lisensi & Kontak

Proyek ini didistribusikan di bawah lisensi terbuka **MIT License**. Lihat berkas `LICENSE` untuk informasi selengkapnya.

* **Domain Aplikasi**: [https://cekloker.uccca.site](https://cekloker.uccca.site)
* **Repositori GitHub**: [https://github.com/Gee123a/cekloker-ai](https://github.com/Gee123a/cekloker-ai)
* **Kritik & Masukan**: [Buka Issue Baru](https://github.com/Gee123a/cekloker-ai/issues/new)

<p align="right">(<a href="#readme-top">kembali ke atas ↑</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/Gee123a/cekloker-ai.svg?style=for-the-badge&color=blue
[contributors-url]: https://github.com/Gee123a/cekloker-ai/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/Gee123a/cekloker-ai.svg?style=for-the-badge&color=blue
[forks-url]: https://github.com/Gee123a/cekloker-ai/network/members
[stars-shield]: https://img.shields.io/github/stars/Gee123a/cekloker-ai.svg?style=for-the-badge&color=gold
[stars-url]: https://github.com/Gee123a/cekloker-ai/stargazers
[issues-shield]: https://img.shields.io/github/issues/Gee123a/cekloker-ai.svg?style=for-the-badge&color=red
[issues-url]: https://github.com/Gee123a/cekloker-ai/issues
[license-shield]: https://img.shields.io/github/license/Gee123a/cekloker-ai.svg?style=for-the-badge&color=green
[license-url]: https://github.com/Gee123a/cekloker-ai/blob/main/LICENSE

[nextjs-shield]: https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js
[nextjs-url]: https://nextjs.org/
[supabase-shield]: https://img.shields.io/badge/Supabase-Database-3ECF8E?style=for-the-badge&logo=supabase
[supabase-url]: https://supabase.com/
[cloudpanel-shield]: https://img.shields.io/badge/CloudPanel-VPS-2563EB?style=for-the-badge&logo=linux
[cloudpanel-url]: https://www.cloudpanel.io/

[nextjs-badge]: https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white
[cloudpanel-badge]: https://img.shields.io/badge/CloudPanel_Host-2563EB?style=flat-square&logo=serverfault&logoColor=white
[letsencrypt-badge]: https://img.shields.io/badge/Let's_Encrypt-003A70?style=flat-square&logo=letsencrypt&logoColor=white
[letsencrypt-url]: https://letsencrypt.org/
[supabase-badge]: https://img.shields.io/badge/Supabase_Cloud-3ECF8E?style=flat-square&logo=supabase&logoColor=white
[gemini-badge]: https://img.shields.io/badge/Google_Gemini-4285F4?style=flat-square&logo=google&logoColor=white
[gemini-url]: https://ai.google.dev/
[smtp-badge]: https://img.shields.io/badge/Purelymail_SMTP-EA4335?style=flat-square&logo=gmail&logoColor=white
[smtp-url]: https://purelymail.com/
