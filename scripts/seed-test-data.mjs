// Seed dữ liệu thử qua API đang chạy (pnpm dev). Chạy: node scripts/seed-test-data.mjs
// Không seed ảnh/video: tự tải lên trong giao diện.
const API = process.env.API_URL ?? 'http://localhost:3000/api'

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`)
  return text ? JSON.parse(text) : null
}

const pages = (await call('GET', '/pages')).filter((p) => p.status === 'active')
if (pages.length === 0) throw new Error('Chưa có trang hoạt động nào')
const pageIds = pages.map((p) => p.id)
console.log('Trang:', pages.map((p) => p.name).join(', '))

// 1. Nhóm trang
const GROUP = 'Nhóm thử nghiệm'
let group = (await call('GET', '/groups')).find((g) => g.name === GROUP)
if (!group) group = await call('POST', '/groups', { name: GROUP })
await call('PUT', `/groups/${group.id}/pages`, { pageIds })
console.log('Nhóm:', GROUP)

// 2. Kho nội dung + gán cho nhóm
const POOLS = [
  {
    kind: 'caption',
    name: 'Caption thử nghiệm',
    texts: [
      '{Chào buổi sáng|Xin chào|Hello} cả nhà! {Chúc mọi người một ngày vui vẻ|Ngày mới năng lượng nhé} ☀️',
      'Mẹo nhỏ hôm nay: {uống đủ nước|ngủ đủ giấc|đi bộ 15 phút} mỗi ngày giúp bạn khỏe hơn 💪',
      'Bạn thích {cà phê|trà sữa|nước ép} hơn? Bình luận cho mình biết nhé 👇',
      'Cuối tuần này bạn có kế hoạch gì chưa? #cuoituan #thugian',
      '{Cảm ơn|Thanks} mọi người đã theo dõi trang ❤️ {Đừng quên|Nhớ} bấm theo dõi để không bỏ lỡ bài mới!',
    ],
  },
  {
    kind: 'comment',
    name: 'Bình luận đầu thử nghiệm',
    texts: [
      '👉 Theo dõi trang để xem thêm nhiều nội dung hay nhé!',
      '{Bạn nghĩ sao|Bạn thấy thế nào}? Để lại bình luận bên dưới 👇',
      'Chia sẻ cho bạn bè nếu thấy hữu ích nha ❤️',
    ],
  },
  {
    kind: 'link',
    name: 'Link thử nghiệm',
    texts: [
      'https://vnexpress.net',
      'https://tuoitre.vn',
      'https://github.com',
    ],
  },
]
const existingPools = await call('GET', '/pools')
for (const p of POOLS) {
  let pool = existingPools.find((x) => x.kind === p.kind && x.name === p.name)
  if (!pool) {
    pool = await call('POST', '/pools', { kind: p.kind, name: p.name })
    await call('POST', `/pools/${pool.id}/items`, { texts: p.texts })
  }
  await call('PUT', '/pools/assign', {
    ownerType: 'group',
    ownerId: group.id,
    kind: p.kind,
    poolId: pool.id,
  })
  console.log(`Kho ${p.kind}: ${p.name}`)
}

// 3. Quy tắc lịch
await call('PUT', '/rules/global', {
  rule: {
    type: 'fixed_slots',
    slots: [
      { timeOfDay: '08:00', weekdays: [] },
      { timeOfDay: '12:00', weekdays: [] },
      { timeOfDay: '20:00', weekdays: [] },
    ],
    firstPostImmediately: false,
    quietHours: true,
  },
})
await call('PUT', '/rules', {
  targets: [{ type: 'group', id: group.id }],
  rule: {
    type: 'interval',
    intervalMinutes: 120,
    firstPostImmediately: false,
    quietHours: true,
  },
})
console.log('Quy tắc: chung = 08:00/12:00/20:00; nhóm = mỗi 120 phút, không đăng ban đêm')

// 4. Bài text/link, hẹn từ ngày mai (giờ Việt Nam) để kịp xem/huỷ trước khi đăng
if ((await call('GET', '/targets')).length > 0) {
  console.log('Đã có bài, bỏ qua tạo bài')
} else {
  const tomorrow = new Date(Date.now() + 24 * 3600_000)
  const ymd = tomorrow.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  const at = (hhmm) => new Date(`${ymd}T${hhmm}:00+07:00`).toISOString()

  const POSTS = [
    { kind: 'text', content: '[TEST] Bài văn bản đơn giản, đăng thử từ Tool Auto Post 🚀', time: '09:00' },
    {
      kind: 'text',
      content: '[TEST] {Xin chào|Chào bạn}! Đây là bài thử spintax, mỗi trang sẽ ra một biến thể khác nhau.',
      firstComment: '[TEST] Bình luận đầu tự động 👇',
      time: '10:30',
    },
    { kind: 'text', content: '', time: '13:00' }, // lấy caption + bình luận từ kho
    {
      kind: 'link',
      content: '[TEST] Bài chia sẻ link có nhập sẵn đường dẫn',
      linkUrl: 'https://www.wikipedia.org',
      time: '15:00',
    },
    { kind: 'link', content: '[TEST] Bài link lấy đường dẫn từ kho', time: '17:30' },
  ]
  for (const p of POSTS) {
    const draft = {
      kind: p.kind,
      content: p.content,
      ...(p.linkUrl ? { linkUrl: p.linkUrl } : {}),
      ...(p.firstComment ? { firstComment: p.firstComment } : {}),
      mediaIds: [],
      pageIds,
      schedule: { mode: 'at', at: at(p.time) },
    }
    const targets = await call('POST', '/posts/preview', draft)
    await call('POST', '/posts', { ...draft, targets })
    console.log(`Bài ${p.kind} lúc ${p.time} ${ymd}`)
  }
}
console.log('Xong.')
