"""CSV and PDF report generation grounded in DB analytics & ML outputs (Module 12)."""

import csv
from datetime import datetime, timezone
import io

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.schemas.analytics import AnalyticsOverviewResponse


def generate_csv_report(overview: AnalyticsOverviewResponse) -> str:
    """Serialize time-series readings + trained ML risk assessment fields to CSV."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "recorded_at",
        "storage_unit_name",
        "batch_code",
        "source",
        "temperature_c",
        "relative_humidity_pct",
        "grain_moisture_pct",
        "co2_ppm",
        "fungal_risk_level",
        "fungal_risk_score",
        "pest_risk_level",
        "pest_risk_score",
        "anomaly_detected",
        "model_versions_used",
    ])
    models_str = ";".join(overview.model_versions_used) or "ensemble-v1.0.0"
    for pt in overview.time_series:
        writer.writerow([
            pt.recorded_at.isoformat(),
            pt.storage_unit_name,
            pt.batch_code,
            pt.source,
            pt.temperature_c,
            pt.relative_humidity_pct,
            pt.grain_moisture_pct,
            pt.co2_ppm,
            pt.fungal_risk_level or "Unassessed",
            pt.fungal_risk_score if pt.fungal_risk_score is not None else "",
            pt.pest_risk_level or "Unassessed",
            pt.pest_risk_score if pt.pest_risk_score is not None else "",
            pt.anomaly_detected,
            models_str,
        ])
    return buf.getvalue()


def generate_pdf_report(
    overview: AnalyticsOverviewResponse,
    *,
    requester_email: str,
) -> bytes:
    """Generate a structured PDF summary report using pure-Python ReportLab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, title="GrainGuard AI Storage Report")
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("GrainGuard AI — Storage & ML Risk Report", styles["Title"]))
    elements.append(
        Paragraph(
            f"Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | "
            f"Requested by: {requester_email}",
            styles["Normal"],
        )
    )
    elements.append(
        Paragraph(
            f"Deployed ML Models Referenced: {', '.join(overview.model_versions_used) or 'ensemble-v1.0.0'}",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 12))

    # Summary Table
    s = overview.summary
    elements.append(Paragraph("1. Summary Statistics", styles["Heading2"]))
    summary_data = [
        ["Metric", "Value", "Metric", "Value"],
        ["Total Readings", str(s.total_readings), "Simulated / Manual / IoT", f"{s.simulated_readings} / {s.manual_readings} / {s.iot_readings}"],
        ["ML Assessments", str(s.total_assessments), "Detected Anomalies", str(s.total_anomalies)],
        ["Total / Open Alerts", f"{s.total_alerts} / {s.open_alerts}", "Avg / Max Temp (C)", f"{s.avg_temperature_c or '-'} / {s.max_temperature_c or '-'}"],
        ["Avg / Max Moisture (%)", f"{s.avg_moisture_pct or '-'} / {s.max_moisture_pct or '-'}", "Avg / Max CO2 (ppm)", f"{s.avg_co2_ppm or '-'} / {s.max_co2_ppm or '-'}"],
    ]
    t_sum = Table(summary_data, colWidths=[130, 125, 130, 125])
    t_sum.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#143326")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d1d5db")),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    elements.append(t_sum)
    elements.append(Spacer(1, 14))

    # Storage Unit Comparison
    elements.append(Paragraph("2. Storage Unit Comparison", styles["Heading2"]))
    if overview.storage_comparisons:
        comp_rows = [["Unit", "Hermetic", "Readings", "Max Moist %", "Fungal Risk", "Pest Risk", "Open Alerts"]]
        for c in overview.storage_comparisons:
            comp_rows.append([
                c.storage_unit_name[:22],
                "Yes" if c.is_hermetic else "No",
                str(c.readings_count),
                str(c.max_moisture_pct if c.max_moisture_pct is not None else "-"),
                c.latest_fungal_risk or "-",
                c.latest_pest_risk or "-",
                str(c.open_alerts_count),
            ])
        t_comp = Table(comp_rows, colWidths=[125, 55, 55, 65, 70, 70, 70])
        t_comp.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1b4332")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d1d5db")),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("PADDING", (0, 0), (-1, -1), 4),
        ]))
        elements.append(t_comp)
    else:
        elements.append(Paragraph("No storage units available for the selected filters.", styles["Normal"]))

    elements.append(Spacer(1, 14))
    elements.append(
        Paragraph(
            "Scientific & Provenance Note: Simulated readings represent synthetic test trajectories "
            "and are counted separately from manual or physical sensor measurements. ML risk levels "
            "indicate environmental suitability only and do not confirm fungal contamination or pest infestation.",
            styles["Italic"],
        )
    )

    doc.build(elements)
    return buf.getvalue()
