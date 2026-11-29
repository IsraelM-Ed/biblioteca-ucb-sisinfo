import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

export function downloadPdf(title, columns, rows, period) {
  const doc = new jsPDF({ orientation: 'landscape' })
  doc.setFontSize(16)
  doc.text(title, 14, 16)
  doc.setFontSize(9)
  doc.text(`Biblioteca UCB - Fecha de generación: ${new Date().toLocaleString('es-BO')}`, 14, 23)
  if (period) doc.text(`Periodo: ${period}`, 14, 29)
  autoTable(doc, {
    head: [columns.map((column) => column.label)],
    body: rows.map((row) => columns.map((column) => String(row[column.key] ?? '—'))),
    startY: period ? 34 : 28,
  })
  doc.save(`${title.toLowerCase().replaceAll(' ', '-')}.pdf`)
}
