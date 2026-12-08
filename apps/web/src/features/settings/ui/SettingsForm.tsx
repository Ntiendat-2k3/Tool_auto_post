import { Alert, Button, Form, Input, InputNumber } from 'antd'
import { useEffect } from 'react'
import { useSaveSettings, useSettings } from '../use-settings'

type Values = {
  fbAppId: string
  fbAppSecret: string
  spacingMinMinutes: number
  spacingMaxMinutes: number
  missedGraceHours: number
}

export function SettingsForm() {
  const query = useSettings()
  const save = useSaveSettings()
  const [form] = Form.useForm<Values>()

  useEffect(() => {
    if (query.data) {
      form.setFieldsValue({
        fbAppId: query.data.fbAppId,
        fbAppSecret: '',
        spacingMinMinutes: query.data.spacingMinMinutes,
        spacingMaxMinutes: query.data.spacingMaxMinutes,
        missedGraceHours: query.data.missedGraceHours,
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
      onFinish={(v) => save.mutate(v)}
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
      <Form.Item
        name="spacingMinMinutes"
        label="Giãn cách tối thiểu (phút)"
        rules={[{ required: true, message: 'Nhập số phút' }]}
      >
        <InputNumber min={0} precision={0} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item
        name="spacingMaxMinutes"
        label="Giãn cách tối đa (phút)"
        dependencies={['spacingMinMinutes']}
        rules={[
          { required: true, message: 'Nhập số phút' },
          ({ getFieldValue }) => ({
            validator: (_, v: number | null) =>
              v == null || v >= getFieldValue('spacingMinMinutes')
                ? Promise.resolve()
                : Promise.reject(
                    new Error('Tối đa phải lớn hơn hoặc bằng tối thiểu'),
                  ),
          }),
        ]}
      >
        <InputNumber min={0} precision={0} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item
        name="missedGraceHours"
        label="Số giờ chờ trước khi coi là lỡ lịch"
        rules={[{ required: true, message: 'Nhập số giờ' }]}
      >
        <InputNumber min={1} precision={0} style={{ width: '100%' }} />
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
