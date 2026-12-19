import { Typography } from 'antd'

const STEPS = [
  'Tạo một app trên Meta for Developers, loại Business.',
  'Thêm năm quyền: pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement, read_insights (để xem lượt xem, người theo dõi ở Tổng quan).',
  'Sao chép App ID và App Secret của app vào form Cài đặt bên cạnh.',
  'Mở Graph API Explorer, chọn app vừa tạo, cấp đủ năm quyền trên và lấy User Token.',
  'Vào màn Fanpage, bấm "+ Thêm trang" và dán User Token để chọn các trang cần quản lý.',
]

export function MetaAppGuide() {
  return (
    <div>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        Cách kết nối app Meta
      </Typography.Title>
      <ol style={{ paddingLeft: 20, display: 'grid', gap: 8 }}>
        {STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <Typography.Paragraph type="secondary">
        Lưu ý: khi app còn ở chế độ Development, bài đăng có thể chỉ hiển thị
        với những tài khoản có vai trò trong app (cần xác nhận lại).
      </Typography.Paragraph>
    </div>
  )
}
