// Nomor layanan resmi. Dicek 2 Des 2026.
// Jangan tambah nomor tanpa sumber resmi. Bank/e-wallet lain tanpa nomor: pengguna cek kartu ATM atau aplikasi resmi.

// BCA: https://www.bca.co.id/id/individu/layanan/customer-service/halobca
// Mandiri: https://www.bankmandiri.co.id/contact-us
// SeaBank: https://www.seabank.co.id/pusat-bantuan/
// OVO: https://www.ovo.id/faq
// GoPay: https://gopay.co.id/support
export const HOTLINES = {
  BCA: { tel: '1500888' },
  Mandiri: { tel: '14000' },
  SeaBank: { tel: '1500130' },
  OVO: { tel: '1500696' },
  GoPay: { tel: '1500729' },
};

// Tidak ada nomor terverifikasi: tampilkan petunjuk, jangan tampilkan nomor.
export const NO_HOTLINE = ['BRI', 'BNI', 'BSI', 'CIMB Niaga', 'BTN', 'Permata', 'Danamon', 'Bank Jago', 'DANA', 'ShopeePay', 'Lainnya'];

export const BANK_OPTIONS = [...Object.keys(HOTLINES), ...NO_HOTLINE];

// OJK 157, dicek 2 Des 2026. Rujukan: https://iasc.ojk.go.id
export const OJK = { tel: '157', iasc: 'https://iasc.ojk.go.id' };
