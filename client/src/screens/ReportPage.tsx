import { Alert } from '@mantine/core'
import { useParams, useSearch } from '@tanstack/react-router'
import { useReport } from '../platform/meta'
import { useText } from '../platform/useText'
import { ReportScreen } from '../report/ReportScreen'

/** One report of /meta.reports, with the parameters of the run the URL names. */
export function ReportPage(): React.JSX.Element {
  const t = useText()
  const { reportKey } = useParams({ from: '/reports/$reportKey' })
  const search = useSearch({ from: '/reports/$reportKey' })
  const report = useReport(reportKey)
  if (!report) return <Alert color="gray">{t('notInMeta')}</Alert>
  // Keyed by the run: back, forward or a link to another run start its form afresh.
  const run = new URLSearchParams(search).toString()
  return <ReportScreen key={`${report.key}?${run}`} report={report} search={search} />
}
