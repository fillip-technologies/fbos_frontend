import FileFormatPanel, { downloadText } from '@/shared/components/FileFormatPanel.jsx'

export { downloadText }

export default function LeadFileFormat({ format, open = true }) {
  return (
    <FileFormatPanel
      format={format}
      open={open}
      templateFileName="lead-import-template.csv"
      allowExtra
      extraNote="Kept with the lead’s imported details."
    />
  )
}
