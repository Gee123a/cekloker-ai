export default function manifest() {
  return {
    name: 'CekLoker.ai',
    short_name: 'CekLoker',
    start_url: '/',
    display: 'standalone',
    theme_color: '#1D4ED8',
    background_color: '#F5F7FA',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    share_target: {
      action: '/share',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [{ name: 'image', accept: ['image/*'] }],
      },
    },
  };
}
