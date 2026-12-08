import { Alert, Button, Form, Input } from 'antd'
import { useEffect } from 'react'
import { useSaveSettings, useSettings } from '../use-settings'

type Values = {
  fbAppId: string
  fbAppSecret: string
}

/** Meta App (App ID, App Secret). Lưu theo kiểu vá: các cài đặt khác giữ nguyên. */
export function SettingsForm() {
  const query = useSettings()
  const save = useSaveSettings()
  const [form] = Form.useForm<Values>()

  useEffect(() => {
    if (query.data) {
      form.setFieldsValue({
        fbAppId: query.data.fbAppId,
        fbAppSecret: '',
      })
    }
  }, [query.data, form])

  if (query.isError) {
    return <Alert type="error" showIcon message="Không tải được cài đặt" />
  }

  return (
    <Form
      form={form}
      layout="vertical"
      disabled={query.isPending}
      onFinish={(v) =>
        save.mutate({
          fbAppId: v.fbAppId,
          // Bỏ trống ⇒ không gửi, máy chủ giữ App Secret cũ.
          ...(v.fbAppSecret ? { fbAppSecret: v.fbAppSecret } : {}),
        })
      }
    >
      <Form.Item
        name="fbAppId"
        label="App ID"
        rules={[{ required: true, message: 'Nhập App ID' }]}
      >
        <Input autoComplete="off" />
      </Form.Item>
      <Form.Item name="fbAppSecret" label="App Secret">
        <Input.Password
          autoComplete="new-password"
          placeholder={query.data?.hasAppSecret ? 'Đã lưu' : ''}
        />
      </Form.Item>
      {save.isError && (
        <Alert
          type="error"
          showIcon
          message={save.error.message}
          style={{ marginBottom: 16 }}
        />
      )}
      {save.isSuccess && (
        <Alert
          type="success"
          showIcon
          message="Đã lưu cài đặt"
          style={{ marginBottom: 16 }}
        />
      )}
      <Button
        type="primary"
        shape="round"
        htmlType="submit"
        loading={save.isPending}
      >
        Lưu cài đặt
      </Button>
    </Form>
  )
}
