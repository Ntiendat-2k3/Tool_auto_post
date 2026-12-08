import dayjs, { type Dayjs } from 'dayjs'
import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'

dayjs.extend(utc)
dayjs.extend(timezone)

export const TZ = 'Asia/Ho_Chi_Minh'
const WALL = 'YYYY-MM-DDTHH:mm:ss'

/** Hiển thị một thời điểm ISO theo giờ Việt Nam. */
export function formatVn(iso: string, fmt = 'DD/MM/YYYY HH:mm'): string {
  return dayjs(iso).tz(TZ).format(fmt)
}

/** Giá trị DatePicker (đồng hồ treo tường) -> ISO, hiểu theo giờ Việt Nam. */
export function pickerToIso(v: Dayjs): string {
  return dayjs.tz(v.format(WALL), TZ).toISOString()
}

/** ISO -> giá trị DatePicker hiển thị đúng giờ Việt Nam bất kể múi giờ trình duyệt. */
export function isoToPicker(iso: string): Dayjs {
  return dayjs(formatVn(iso, WALL))
}
